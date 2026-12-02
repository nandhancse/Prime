from rest_framework.decorators import api_view, authentication_classes
from rest_framework.response import Response


@api_view(['GET'])
@authentication_classes([])
def health_check(request):
    """Return a simple response so clients can verify the API is available."""
    return Response(
        {
            'status': 'ok',
            'message': 'PRime backend is running',
        }
    )
