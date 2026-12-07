# Supabase Email Templates

This directory contains branded email templates for Finzen's Supabase authentication emails.

## Templates

1. **confirm-signup.html** - Email confirmation for new user signups
2. **magic-link.html** - Magic link email for existing users (duplicate signup scenario)
3. **reset-password.html** - Password reset email

## Setup Instructions

### 1. Host Your Logo

Before using these templates, you need to host your logo at a publicly accessible URL. Options:

- **Vercel**: Upload `logo-light.png` to your `public` folder and reference it as `https://your-domain.com/logo-light.png`
- **CDN**: Upload to a CDN service (Cloudflare, AWS S3, etc.)
- **GitHub**: Host in a public repository

### 2. Update Logo URLs

In each template file, replace `https://your-domain.com/logo-light.png` with your actual logo URL:

```html
<img src="https://your-domain.com/logo-light.png" alt="Finzen Logo" ... />
```

### 3. Configure in Supabase Dashboard

1. Go to **Authentication** → **Email Templates** in your Supabase Dashboard
2. For each template type:
   - **Confirm Signup**: Copy the contents of `confirm-signup.html`
   - **Magic Link**: Copy the contents of `magic-link.html`
   - **Reset Password**: Copy the contents of `reset-password.html`
3. Paste the HTML into the respective template editor
4. Save the changes

### 4. Test Your Emails

After configuring:
1. Test signup confirmation by creating a new account
2. Test magic link by attempting to sign up with an existing email
3. Test password reset by clicking "Forgot password?"

## Template Features

- ✅ Matches Finzen branding (colors, fonts, styling)
- ✅ Responsive design (works on mobile and desktop)
- ✅ Accessible HTML structure
- ✅ Professional appearance
- ✅ Clear call-to-action buttons
- ✅ Fallback text links for email clients that don't support buttons

## Customization

All templates use:
- **Font**: Montserrat (with fallbacks)
- **Primary Color**: Black (#000000) for buttons
- **Background**: Light gray (#E9E9E9)
- **Card Background**: #ECECEC
- **Text Colors**: #000000 (primary), #2D2D2D (secondary), #4A4A4A (muted)
- **Accent Color**: #0284c7 (primary blue for links)

To customize colors, search and replace the hex codes in the template files.

## Notes

- Email clients have limited CSS support, so all styles are inline
- The templates use table-based layouts for maximum compatibility
- Montserrat font may not be available in all email clients, so fallback fonts are included
- Logo images must be hosted publicly - Supabase cannot serve local files

