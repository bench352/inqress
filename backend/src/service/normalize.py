import functools

import phonenumbers


@functools.lru_cache(maxsize=4096)
def parse_phone(raw_phone: str | None, default_region: str) -> tuple[str, str] | None:
    if not raw_phone:
        return None
    try:
        parsed = phonenumbers.parse(raw_phone, default_region)
    except phonenumbers.NumberParseException:
        return None
    if not phonenumbers.is_valid_number(parsed):
        return None
    phone = str(parsed.national_number)
    country_code = f"+{parsed.country_code}"
    return country_code, phone
