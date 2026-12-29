"""add guest attributes

Revision ID: 7e3a9c5b1d2f
Revises: 31fd974c2666
Create Date: 2026-12-28
"""

from alembic import op
import sqlalchemy as sa


revision = "7e3a9c5b1d2f"
down_revision = "31fd974c2666"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "event_attribute",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("event_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column(
            "show_on_ticket", sa.Boolean(), nullable=False, server_default=sa.false()
        ),
        sa.Column(
            "show_at_checkin", sa.Boolean(), nullable=False, server_default=sa.false()
        ),
        sa.ForeignKeyConstraint(["event_id"], ["event.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("event_id", "name", name="uq_event_attribute_event_name"),
    )
    op.create_table(
        "participant_attribute",
        sa.Column("participant_id", sa.Uuid(), nullable=False),
        sa.Column("attribute_id", sa.Uuid(), nullable=False),
        sa.Column("value", sa.String(200), nullable=False, server_default=""),
        sa.ForeignKeyConstraint(
            ["participant_id"], ["participant.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["attribute_id"], ["event_attribute.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("participant_id", "attribute_id"),
    )
    op.create_table(
        "data_source_attribute",
        sa.Column("data_source_id", sa.Uuid(), nullable=False),
        sa.Column("attribute_id", sa.Uuid(), nullable=False),
        sa.Column("column_name", sa.String(), nullable=False),
        sa.ForeignKeyConstraint(
            ["data_source_id"], ["data_source.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["attribute_id"], ["event_attribute.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("data_source_id", "attribute_id"),
    )


def downgrade() -> None:
    op.drop_table("data_source_attribute")
    op.drop_table("participant_attribute")
    op.drop_table("event_attribute")
