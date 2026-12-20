# RatSupport Pro Safe Edition

Version: 1.0.0

## Components
- Android Kotlin application
- Node.js Express backend
- Socket.IO dashboard
- JWT admin authentication
- IPv4 / IPv6 network binding
- Device enrollment
- Device health reporting
- Monthly and lifetime license records

## Installation

1. Install Termux dependencies.
2. Run scripts/install.sh.
3. Configure administrator credentials.
4. Start the server using server/start.sh.
5. Open http://127.0.0.1:8080.

## Android

Open the android folder in Android Studio.
Allow Gradle synchronization.
Build the APK using Build > Build APK(s).

## Pairing

1. Login to the admin dashboard.
2. Generate a pairing code.
3. Enter the server address in Android.
4. Enter the six-digit pairing code.
5. Review and accept enrollment consent.
6. Send device health information.

## Security

- Use HTTPS in production.
- Never share admin passwords.
- Do not expose the development HTTP server directly to the internet.
- Use explicit device enrollment.
- Revoke devices when no longer authorized.

## Licensing

Monthly and lifetime license records can be generated
from the administrator dashboard.

License records in this release are administrative records,
not a complete client-side license enforcement system.
