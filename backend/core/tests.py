from rest_framework.test import APITestCase


class HealthCheckTests(APITestCase):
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
