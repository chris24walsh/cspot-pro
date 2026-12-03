"""Save harmony arrangement metadata and deferred note data with each song."""

import sqlalchemy as sa
from alembic import op

revision = "0081_song_harmony"
down_revision = "0080_recording_visuals"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("songs", sa.Column("harmony_summary", sa.JSON(), nullable=True))
    op.add_column("songs", sa.Column("harmony_data", sa.JSON(), nullable=True))


def downgrade():
    op.drop_column("songs", "harmony_data")
    op.drop_column("songs", "harmony_summary")
