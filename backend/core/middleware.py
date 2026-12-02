from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.utils import timezone


def client_timezone(get_response):
    def middleware(request):
        name = request.headers.get('X-Prime-Timezone', '')
        if name and len(name) <= 64:
            try:
                tz = ZoneInfo(name)
            except (ZoneInfoNotFoundError, ValueError):
                pass
            else:
                with timezone.override(tz):
                    return get_response(request)
        return get_response(request)

    return middleware
