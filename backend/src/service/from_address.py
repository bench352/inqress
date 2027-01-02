import email.utils

FROM_ADDRESS_ERROR = "from_address is not an email address"


def resolve_from_address(from_address: str | None, username: str) -> str:
    """The address a message is sent from. Empty means the SMTP username."""
    value = " ".join((from_address or "").splitlines()).strip()
    if not value:
        return username
    _name, address = email.utils.parseaddr(value)
    if "@" not in address:
        # A configured value that cannot be used is a mistake, not a fallback.
        raise ValueError(FROM_ADDRESS_ERROR)
    return address
