from rest_framework.throttling import AnonRateThrottle


class AuthRateThrottle(AnonRateThrottle):
    """Per-IP limit on register/login/refresh to slow down brute force."""

    scope = "auth"
