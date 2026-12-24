"""Persist service placements for sections owned by the day's worship set."""
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.modules.planning.models import Plan, PlanItem, PlanType


def sync_worship_sections(session: Session, worship: Plan, *, reorder: bool = False) -> None:
    plan_type = session.get(PlanType, worship.plan_type_id)
    if not plan_type or plan_type.name != "Worship Set":
        return
    session.flush()
    sections = list(session.scalars(select(PlanItem).where(
        PlanItem.plan_id == worship.id, PlanItem.deleted_at.is_(None),
        PlanItem.parent_item_id.is_(None), PlanItem.item_type == "worship_set",
    ).order_by(PlanItem.sequence, PlanItem.created_at)))
    if not sections:
        return
    services = list(session.scalars(select(Plan).join(PlanType).where(
        Plan.deleted_at.is_(None), PlanType.name != "Worship Set",
        func.date(Plan.service_date) == worship.service_date.date(),
    )))
    for service in services:
        roots = list(session.scalars(select(PlanItem).where(
            PlanItem.plan_id == service.id, PlanItem.deleted_at.is_(None),
            PlanItem.parent_item_id.is_(None),
        ).order_by(PlanItem.sequence, PlanItem.created_at)))
        for section in sections:
            placement = next((item for item in roots if (item.presentation_options or {}).get("worship_section_id") == section.id), None)
            if placement:
                placement.title = section.title
                continue  # Preserve the service leader's placement around the sermon.
            # The first named section starts in worship; subsequent sections go
            # after the sermon. Operators can freely reposition either in Present.
            has_named_section = any((item.presentation_options or {}).get("worship_section_id") for item in roots)
            preceding_types = {"sermon", "worship_set"} if has_named_section else {"worship_set"}
            previous = max((item.sequence for item in roots if item.item_type in preceding_types), default=Decimal(20))
            following = min((item.sequence for item in roots if item.sequence > previous), default=previous + 20)
            placement = PlanItem(
                plan_id=service.id, item_type="worship_set", title=section.title,
                sequence=(previous + following) / 2,
                presentation_options={"worship_section_id": section.id},
            )
            session.add(placement)
            roots.append(placement)
        if reorder:
            # Reuse the existing worship slots so the sermon and other service
            # items stay put when the worship team reorders its sections.
            by_source = {(item.presentation_options or {}).get("worship_section_id"): item for item in roots}
            slots = sorted(by_source[section.id].sequence for section in sections)
            for section, sequence in zip(sections, slots):
                by_source[section.id].sequence = sequence
    session.flush()
