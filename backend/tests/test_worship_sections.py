from datetime import UTC, datetime
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import patch

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.core.database import Base
from app.modules.planning.models import Plan, PlanItem, PlanType
from app.modules.planning.worship_sections import sync_worship_sections
from app.modules.planning.routes import create_plan_item, update_plan_item, move_plan_item
from app.modules.planning.schemas import PlanItemCreate, PlanItemUpdate, PlanItemMove


def test_worship_sections_get_distinct_persistent_service_placements():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        service_type, worship_type = PlanType(name="Christmas Eve"), PlanType(name="Worship Set")
        session.add_all([service_type, worship_type]); session.flush()
        day = datetime(2026, 12, 24, tzinfo=UTC)
        service = Plan(plan_type_id=service_type.id, service_date=day, title="Service")
        worship = Plan(plan_type_id=worship_type.id, service_date=day, title="Songs")
        session.add_all([service, worship]); session.flush()
        sermon = PlanItem(plan_id=service.id, item_type="sermon", title="Sermon", sequence=40)
        session.add(sermon); session.commit()
        with (
            patch("app.modules.planning.routes.require_plan_editable"),
            patch("app.modules.planning.routes.list_role_names", return_value=[]),
            patch("app.modules.planning.routes.presenter_cannot_change_outline", return_value=False),
            patch("app.modules.planning.routes.plan_item_to_read", side_effect=lambda session, item: item),
        ):
            opening = create_plan_item(worship.id, PlanItemCreate(item_type="worship_set", title="Opening worship", sequence=10), SimpleNamespace(id="user"), session)
            closing = create_plan_item(worship.id, PlanItemCreate(item_type="worship_set", title="Closing worship", sequence=20), SimpleNamespace(id="user"), session)
            placements = list(session.scalars(select(PlanItem).where(PlanItem.plan_id == service.id, PlanItem.item_type == "worship_set")))
            assert len(placements) == 2
            links = {item.presentation_options["worship_section_id"]: item for item in placements}
            assert set(links) == {opening.id, closing.id}
            assert links[opening.id].sequence < sermon.sequence < links[closing.id].sequence
            # The service leader can adjust placements independently.
            links[opening.id].sequence = Decimal(20)
            closing_id = links[closing.id].id
            closing_sequence = links[closing.id].sequence
            session.commit()
            update_plan_item(opening.id, PlanItemUpdate(title="Opening carols"), SimpleNamespace(id="user"), session)
            sync_worship_sections(session, worship); session.commit()
            assert links[opening.id].title == "Opening carols"
            assert links[opening.id].sequence == Decimal(20)
            assert links[closing.id].id == closing_id
            assert links[closing.id].sequence == closing_sequence
            assert links[opening.id].sequence < sermon.sequence < links[closing.id].sequence
            assert len(list(session.scalars(select(PlanItem).where(PlanItem.plan_id == service.id, PlanItem.item_type == "worship_set")))) == 2

            move_plan_item(opening.id, PlanItemMove(plan_id=worship.id, parent_item_id=None, after_item_id=closing.id), SimpleNamespace(id="user"), session)
            assert links[closing.id].sequence < sermon.sequence < links[opening.id].sequence
            assert links[closing.id].id == closing_id
