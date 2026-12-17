# Security Policy

DineOS handles restaurant operations and may integrate with customer, staff, payment, and business data. Please report security concerns responsibly.

## Supported versions

Security fixes are currently intended for the latest code on the default `main` branch. There are no separately maintained release branches at this time.

## Reporting a vulnerability

**Please do not disclose security vulnerabilities in public GitHub issues, discussions, or pull requests.**

Use GitHub's private vulnerability reporting feature for this repository if it is enabled. Otherwise, contact the maintainer privately through:

https://github.com/bhav-17

Include a clear description, affected component or file, potential impact, and reproducible steps. Avoid including real customer data, credentials, or other sensitive information.

Please allow the maintainer reasonable time to investigate and coordinate a fix before making the issue public. Do not access, modify, or delete data that does not belong to you while investigating.

## Security-sensitive areas

Please take particular care around:

- Tenant isolation and Supabase Row Level Security.
- Authentication, staff PINs, sessions, and authorization.
- Supabase service-role credentials and other server-side secrets.
- Razorpay payment verification, webhooks, refunds, and reconciliation.
- Order totals, inventory deductions, and concurrent operations.
- File uploads, receipt access, and customer information.

Thank you for helping keep DineOS and its users safe.
