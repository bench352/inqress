"""index attendance participant

Revision ID: 31fd974c2666
Revises: b4c5d6e7f8a9
Create Date: 2026-12-27
"""

from alembic import op

revision = "31fd974c2666"
down_revision = "b4c5d6e7f8a9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index(
        "ix_attendance_log_participant_id",
        "attendance_log",
        ["participant_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_attendance_log_participant_id", table_name="attendance_log")
