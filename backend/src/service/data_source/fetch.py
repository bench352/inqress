import ipaddress
import socket
import urllib.parse

import httpx

import config
import schema.rest
import service.uploads

_FORBIDDEN_HEADERS = {"host", "content-length", "transfer-encoding"}
_TIMEOUT_SECONDS = 60.0
_MAX_REDIRECTS = 5


def _assert_host_allowed(host: str) -> None:
    """Resolve `host` and refuse internal addresses before any connection.

    Residual risk: a hostile DNS server could answer this check with a public
    IP and the actual connection with a private one (DNS rebinding). Pinning
    connections to the checked IP is not worth the complexity — these links
    are saved by the admin themselves.
    """
    allow_private = config.get_config().app.allow_private_data_sources
    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror as e:
        raise ValueError("The link's host could not be resolved") from e
    for info in infos:
        ip = ipaddress.ip_address(str(info[4][0]).split("%")[0])
        # Link-local covers the cloud metadata address (169.254.169.254) and
        # stays blocked even with the private-range opt-in.
        if ip.is_link_local or ip.is_multicast or ip.is_unspecified:
            raise ValueError(
                "The link points to a private or internal address, which is blocked"
            )
        if not ip.is_global and not allow_private:
            raise ValueError(
                "The link points to a private or internal address, which is "
                "blocked. Set app.allow_private_data_sources to true for "
                "LAN-hosted sheets."
            )


def fetch_bytes(
    url: str, headers: list[schema.rest.DataSourceHeader]
) -> tuple[bytes, str]:
    """Download the file. Raises ValueError with something to show the admin."""
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme not in ("http", "https"):
        raise ValueError("The link must start with http:// or https://")
    original_host = parsed.hostname
    if not original_host:
        raise ValueError("The link has no host")
    request_headers: dict[str, str] = {}
    for header in headers:
        name = header.name.strip()
        if not name:
            continue
        if name.lower() in _FORBIDDEN_HEADERS:
            raise ValueError(f"The header '{name}' cannot be set on the request")
        request_headers[name] = header.value

    max_bytes = service.uploads.max_upload_bytes()
    current_url = url
    current_scheme = parsed.scheme
    try:
        # Redirects are followed by hand so every hop's host is checked before
        # connecting; custom headers only travel to the original host.
        with httpx.Client(timeout=_TIMEOUT_SECONDS, follow_redirects=False) as client:
            for _ in range(_MAX_REDIRECTS + 1):
                hop = urllib.parse.urlsplit(current_url)
                if hop.scheme not in ("http", "https"):
                    raise ValueError("The link must start with http:// or https://")
                if current_scheme == "https" and hop.scheme == "http":
                    raise ValueError(
                        "The link redirected from https:// to http://, which is not allowed"
                    )
                if not hop.hostname:
                    raise ValueError("The link has no host")
                _assert_host_allowed(hop.hostname)
                current_scheme = hop.scheme
                hop_headers = request_headers if hop.hostname == original_host else {}
                with client.stream("GET", current_url, headers=hop_headers) as response:
                    if (
                        response.status_code in (301, 302, 303, 307, 308)
                        and "location" in response.headers
                    ):
                        current_url = urllib.parse.urljoin(
                            current_url, response.headers["location"]
                        )
                        continue
                    if response.status_code >= 400:
                        raise ValueError(
                            f"The link returned HTTP {response.status_code}"
                        )
                    content_type = response.headers.get("content-type", "")
                    chunks: list[bytes] = []
                    size = 0
                    for chunk in response.iter_bytes():
                        size += len(chunk)
                        if size > max_bytes:
                            raise ValueError(
                                "The file is larger than the configured upload limit"
                            )
                        chunks.append(chunk)
                    return b"".join(chunks), content_type
        raise ValueError("The link has too many redirects")
    except httpx.HTTPError as e:
        # The link can carry a token in its query string. Keep it out of the message
        # the admin sees and out of the log.
        detail = str(e)
        for secret in (url, parsed.query):
            if secret:
                detail = detail.replace(secret, "...")
        raise ValueError(f"Could not download the link: {detail}") from e


def _download_filename(url: str, content_type: str, data: bytes) -> str:
    path = urllib.parse.urlsplit(url).path.lower()
    if path.endswith(".csv"):
        return "data.csv"
    if path.endswith(".xlsx"):
        return "data.xlsx"
    content_type = content_type.lower()
    if "csv" in content_type:
        return "data.csv"
    if "spreadsheet" in content_type or "excel" in content_type:
        return "data.xlsx"
    if data.startswith(b"PK\x03\x04"):
        return "data.xlsx"
    return "data.csv"
