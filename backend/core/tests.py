from django.test import override_settings
from rest_framework.test import APITestCase


class HealthCheckTests(APITestCase):
    @override_settings(SECURE_SSL_REDIRECT=True, ALLOWED_HOSTS=['healthcheck.railway.app'])
    def test_railway_http_probe_is_exempt_from_https_redirect(self):
        host = {'HTTP_HOST': 'healthcheck.railway.app'}
        health = self.client.get('/api/health/', **host)
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.data['status'], 'ok')
        response = self.client.get('/api/programs/', **host)
        self.assertRedirects(
            response, 'https://healthcheck.railway.app/api/programs/',
            status_code=301, fetch_redirect_response=False,
        )

    @override_settings(SECURE_SSL_REDIRECT=True, SECURE_HSTS_SECONDS=604800, ALLOWED_HOSTS=['api.example.test'])
    def test_forwarded_https_preflight_gets_hsts_and_android_cors_headers(self):
        response = self.client.options(
            '/api/programs/', HTTP_HOST='api.example.test', HTTP_X_FORWARDED_PROTO='https',
            HTTP_ORIGIN='https://localhost', HTTP_ACCESS_CONTROL_REQUEST_METHOD='GET',
            HTTP_ACCESS_CONTROL_REQUEST_HEADERS='authorization,x-prime-timezone',
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers['Strict-Transport-Security'], 'max-age=604800')
        self.assertEqual(response.headers['Access-Control-Allow-Origin'], 'https://localhost')

    def test_android_preflight_allows_timezone_header_without_wildcard(self):
        response = self.client.options(
            '/api/health/', HTTP_ORIGIN='https://localhost',
            HTTP_ACCESS_CONTROL_REQUEST_METHOD='GET',
            HTTP_ACCESS_CONTROL_REQUEST_HEADERS='x-prime-timezone,authorization',
        )
        self.assertEqual(response.headers['Access-Control-Allow-Origin'], 'https://localhost')
        self.assertIn('x-prime-timezone', response.headers['Access-Control-Allow-Headers'])
        denied = self.client.get('/api/health/', HTTP_ORIGIN='https://untrusted.example')
        self.assertNotIn('Access-Control-Allow-Origin', denied.headers)

    def test_health_is_public_with_a_stale_bearer_token(self):
        self.assertEqual(self.client.get('/api/health/', HTTP_AUTHORIZATION='Bearer stale').status_code, 200)

    def test_health_check_returns_status_and_cors_header(self):
        response = self.client.get(
            '/api/health/',
            HTTP_ORIGIN='http://localhost:5173',
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {
                'status': 'ok',
                'message': 'PRime backend is running',
            },
        )
        self.assertEqual(
            response.headers['Access-Control-Allow-Origin'],
            'http://localhost:5173',
        )
