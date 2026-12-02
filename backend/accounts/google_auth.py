from functools import partial

from django.conf import settings
from google.auth import exceptions
from google.auth.transport import requests
from google.oauth2 import id_token


class GoogleTokenError(ValueError):
    pass


class GoogleUnavailable(ValueError):
    pass


def verify_google_identity_token(credential):
    if not settings.GOOGLE_CLIENT_IDS:
        raise GoogleUnavailable('Google login is not configured.')
    try:
        return id_token.verify_oauth2_token(
            credential,
            partial(requests.Request(), timeout=5),
            audience=list(settings.GOOGLE_CLIENT_IDS),
        )
    except exceptions.TransportError as error:
        raise GoogleUnavailable('Google sign-in is temporarily unavailable. Try again.') from error
    except (ValueError, exceptions.GoogleAuthError) as error:
        raise GoogleTokenError('Invalid Google credential.') from error
