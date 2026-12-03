from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.password_validation import validate_password
from django.db import IntegrityError, transaction
from django.utils.text import slugify
from rest_framework import serializers
from rest_framework.exceptions import APIException, AuthenticationFailed
from rest_framework_simplejwt.tokens import RefreshToken

from .google_auth import GoogleTokenError, GoogleUnavailable, verify_google_identity_token
from .models import SocialAccount, UserProfile


User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ['id', 'username', 'email']


class UserProfileSerializer(serializers.ModelSerializer):
    id = serializers.IntegerField(source='user.id', read_only=True)
    username = serializers.CharField(source='user.username', read_only=True)
    email = serializers.EmailField(source='user.email', read_only=True)
    gender_display = serializers.CharField(source='get_gender_display', read_only=True)
    training_experience_display = serializers.CharField(
        source='get_training_experience_display',
        read_only=True,
    )
    primary_fitness_goal_display = serializers.CharField(
        source='get_primary_fitness_goal_display',
        read_only=True,
    )
    preferred_weight_unit_display = serializers.CharField(
        source='get_preferred_weight_unit_display',
        read_only=True,
    )

    class Meta:
        model = UserProfile
        fields = [
            'id',
            'username',
            'email',
            'display_name',
            'date_of_birth',
            'gender',
            'gender_display',
            'height_cm',
            'current_weight_kg',
            'starting_weight_kg',
            'target_weight_kg',
            'training_experience',
            'training_experience_display',
            'primary_fitness_goal',
            'primary_fitness_goal_display',
            'weekly_workout_target',
            'current_training_split',
            'custom_training_split',
            'onboarding_completed',
            'preferred_weight_unit',
            'preferred_weight_unit_display',
            'default_rest_seconds',
            'compact_workout_layout',
            'confirm_before_incomplete_workout',
            'confirm_before_cancel_workout',
            'leaderboard_opt_in',
            'leaderboard_name',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['starting_weight_kg', 'created_at', 'updated_at']

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data['onboarding_completed'] = instance.setup_complete
        return data

    def validate_leaderboard_name(self, value):
        if '@' in value or any(character in value for character in '\r\n'):
            raise serializers.ValidationError('Use a public nickname without an email address.')
        return value

    def validate(self, attrs):
        profile = self.instance or UserProfile()
        already_complete = profile.setup_complete
        if already_complete and attrs.get('onboarding_completed') is False:
            raise serializers.ValidationError({'onboarding_completed': 'Setup is already complete.'})
        errors = profile.setup_errors(attrs)
        if (already_complete or attrs.get('onboarding_completed') is True) and errors:
            raise serializers.ValidationError(errors)
        if 'custom_training_split' in errors and ('current_training_split' in attrs or 'custom_training_split' in attrs):
            raise serializers.ValidationError({'custom_training_split': errors['custom_training_split']})
        if profile.onboarding_completed and not already_complete and attrs.get('onboarding_completed') is not True:
            attrs['onboarding_completed'] = False
        if attrs.get('current_training_split', profile.current_training_split) != UserProfile.TrainingSplit.CUSTOM:
            attrs['custom_training_split'] = ''
        if attrs.get('onboarding_completed') is True and profile.starting_weight_kg is None:
            attrs['starting_weight_kg'] = attrs.get('current_weight_kg', profile.current_weight_kg)
        return attrs


class RegisterSerializer(serializers.ModelSerializer):
    username = serializers.CharField(
        max_length=150,
        validators=User._meta.get_field('username').validators,
    )
    password = serializers.CharField(
        min_length=8,
        required=True,
        trim_whitespace=False,
        write_only=True,
    )
    confirm_password = serializers.CharField(
        min_length=8,
        required=True,
        trim_whitespace=False,
        write_only=True,
    )

    class Meta:
        model = User
        fields = ['username', 'password', 'confirm_password']

    def validate_username(self, value):
        username = User.normalize_username(value.strip())
        if not username:
            raise serializers.ValidationError('Username is required.')
        if User.objects.filter(username__iexact=username).exists():
            raise serializers.ValidationError('A user with this username already exists.')
        return username

    def validate(self, attrs):
        if attrs['password'] != attrs['confirm_password']:
            raise serializers.ValidationError(
                {'confirm_password': 'Passwords do not match.'}
            )

        validate_password(attrs['password'], user=User(username=attrs['username']))
        return attrs

    def create(self, validated_data):
        validated_data.pop('confirm_password')
        try:
            with transaction.atomic():
                return User.objects.create_user(**validated_data)
        except IntegrityError as error:
            if User.objects.filter(username=validated_data['username']).exists():
                raise serializers.ValidationError({'username': 'A user with this username already exists.'}) from error
            raise


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(required=True)
    password = serializers.CharField(
        required=True,
        trim_whitespace=False,
        write_only=True,
    )

    def validate(self, attrs):
        user = authenticate(
            request=self.context.get('request'),
            username=attrs['username'],
            password=attrs['password'],
        )

        if user is None:
            raise AuthenticationFailed('Invalid username or password.')

        if not user.is_active:
            raise AuthenticationFailed('This account is inactive.')

        return session_data(user)


def session_data(user):
    profile, _ = UserProfile.objects.get_or_create(user=user)
    refresh = RefreshToken.for_user(user)
    return {
        'access': str(refresh.access_token),
        'refresh': str(refresh),
        'user': UserSerializer(user).data,
        'profile': UserProfileSerializer(profile).data,
    }


def available_username(name, email):
    base = slugify(name or email.split('@', 1)[0]).replace('-', '_')[:140] or 'prime_user'
    candidate = base
    suffix = 2
    while User.objects.filter(username__iexact=candidate).exists():
        ending = str(suffix)
        candidate = f'{base[:150 - len(ending)]}{ending}'
        suffix += 1
    return candidate


class GoogleServiceUnavailable(APIException):
    status_code = 503


class GoogleLoginSerializer(serializers.Serializer):
    credential = serializers.CharField(max_length=10000)

    def validate(self, attrs):
        try:
            claims = verify_google_identity_token(attrs['credential'])
        except GoogleTokenError as error:
            raise AuthenticationFailed(str(error)) from error
        except GoogleUnavailable as error:
            raise GoogleServiceUnavailable(str(error)) from error

        subject = claims.get('sub')
        email = User.objects.normalize_email(claims.get('email', '')).strip()
        if not subject or not email or claims.get('email_verified') is not True:
            raise AuthenticationFailed('Google account email could not be verified.')

        name = (claims.get('name') or '').strip()[:120]
        avatar_url = (claims.get('picture') or '').strip()[:200]
        identity = SocialAccount.objects.select_related('user').filter(
            provider=SocialAccount.Provider.GOOGLE,
            provider_user_id=subject,
        )
        try:
            user = self.map_identity(identity, subject, email, name, avatar_url, claims.get('hd'))
        except IntegrityError:
            # A concurrent first login may have committed the same Google identity.
            social = identity.first()
            if social is None:
                raise
            user = social.user
        if not user.is_active:
            raise AuthenticationFailed('This account is inactive.')
        return session_data(user)

    @staticmethod
    @transaction.atomic
    def map_identity(identity, subject, email, name, avatar_url, hosted_domain):
        social = identity.first()
        if social:
            user = social.user
            if not user.is_active:
                raise AuthenticationFailed('This account is inactive.')
            for field, value in {'email': email, 'display_name': name, 'avatar_url': avatar_url}.items():
                setattr(social, field, value)
            social.save(update_fields=['email', 'display_name', 'avatar_url', 'updated_at'])
        else:
            matches = list(User.objects.select_for_update().filter(email__iexact=email).order_by('id')[:2])
            user = matches[0] if matches else None
            if user and (
                len(matches) > 1
                or not (email.lower().endswith('@gmail.com') or hosted_domain)
                or user.social_accounts.filter(provider=SocialAccount.Provider.GOOGLE).exclude(
                    provider_user_id=subject,
                ).exists()
            ):
                raise AuthenticationFailed('Use your existing PRime login for this account.')
            if user is None:
                user = User.objects.create_user(username=available_username(name, email), email=email)
            if not user.is_active:
                raise AuthenticationFailed('This account is inactive.')
            SocialAccount.objects.create(
                user=user,
                provider=SocialAccount.Provider.GOOGLE,
                provider_user_id=subject,
                email=email,
                display_name=name,
                avatar_url=avatar_url,
            )

        profile, _ = UserProfile.objects.get_or_create(user=user)
        if name and not profile.display_name:
            profile.display_name = name
            profile.save(update_fields=['display_name', 'updated_at'])
        return user
