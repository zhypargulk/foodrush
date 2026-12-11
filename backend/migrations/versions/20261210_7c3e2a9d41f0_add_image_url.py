"""photos for restaurants and dishes

Revision ID: 7c3e2a9d41f0
Revises: 1b96ddf06a64
Create Date: 2026-12-10 19:20:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "7c3e2a9d41f0"
down_revision: str | None = "1b96ddf06a64"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("restaurants", sa.Column("image_url", sa.String(length=500), nullable=True))
    op.add_column("dishes", sa.Column("image_url", sa.String(length=500), nullable=True))


def downgrade() -> None:
    op.drop_column("dishes", "image_url")
    op.drop_column("restaurants", "image_url")
