"""add email on admission flag

Revision ID: e1b7c4d9f2a6
Revises: c3e8a1b5d7f2
Create Date: 2027-01-02
"""

from alembic import op
import sqlalchemy as sa


revision = "e1b7c4d9f2a6"
down_revision = "c3e8a1b5d7f2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("event") as batch_op:
        batch_op.add_column(
            sa.Column(
                "email_on_admission",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            )
        )


def downgrade() -> None:
    with op.batch_alter_table("event") as batch_op:
        batch_op.drop_column("email_on_admission")
