declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    /** Comma-separated emails that may open the platform admin page. */
    PLATFORM_ADMIN_EMAILS?: string;
    /** Comma-separated user ids of platform admins. When set, PLATFORM_ADMIN_EMAILS is ignored. Set as a secret. */
    PLATFORM_ADMIN_USER_IDS?: string;
    /** Optional. When set, creating a new owner account requires this code. Set with `wrangler secret put`. */
    SIGNUP_CODE?: string;
    /**
     * WhatsApp reminders (Meta WhatsApp Cloud API). Set with `wrangler secret put --env production`. Without the token
     * and phone number id no WhatsApp message is sent. The verify token and app secret are for Meta's webhook
     * (delivery status, and clients replying "STOP").
     */
    WHATSAPP_TOKEN?: string;
    WHATSAPP_PHONE_ID?: string;
    WHATSAPP_VERIFY_TOKEN?: string;
    WHATSAPP_APP_SECRET?: string;
    WHATSAPP_API_VERSION?: string;
    /** Local tests only: a stand-in for Meta's API. */
    WHATSAPP_API_BASE?: string;
    /** Polar billing. Set with `wrangler secret put`. POLAR_SANDBOX=1 uses the sandbox API. */
    POLAR_ACCESS_TOKEN?: string;
    POLAR_PRODUCT_ID?: string;
    POLAR_PRODUCT_ID_YEARLY?: string;
    /** The one-year commitment product (99 ILS a month, charged monthly). Without it that plan isn't offered. */
    POLAR_PRODUCT_ID_COMMIT?: string;
    POLAR_WEBHOOK_SECRET?: string;
    POLAR_SANDBOX?: string;
    /** Tranzila (Israeli card processing) for shekel subscriptions. Secrets, set with `wrangler secret put`. */
    TRANZILA_APP_KEY?: string;
    TRANZILA_SECRET?: string;
    /** The terminals: charges, and the token terminal the card page runs on. Not secret (wrangler.jsonc vars). */
    TRANZILA_TERMINAL?: string;
    TRANZILA_TOKEN_TERMINAL?: string;
    /** Local tests only: stand-ins for Tranzila's API and card page. */
    TRANZILA_API_BASE?: string;
    TRANZILA_IFRAME_BASE?: string;
    /** Full Google Wallet loyalty class id, exactly as Google lists it. */
    GOOGLE_WALLET_CLASS_ID?: string;
    /** Email sending (lib/server/mailer.ts): Cloudflare Email Service binding, or a Resend key. */
    EMAIL?: { send(message: Record<string, unknown>): Promise<unknown> };
    RESEND_API_KEY?: string;
    /** Sender, e.g. "Perkly <no-reply@perkly.shop>". */
    MAIL_FROM?: string;
    /** "1" only in local development: emails are printed to the log instead of sent. */
    MAIL_DEV_LOG?: string;
    /** Wallet messages sent per cron run (default 12). Raise on the Workers Paid plan. */
    WALLET_BATCH?: string;
    /** Google Wallet. Issuer id is a Variable; the service-account JSON key is a Secret. */
    GOOGLE_WALLET_ISSUER_ID?: string;
    GOOGLE_WALLET_SA_KEY?: string;
    APPLE_PASS_KEY?: string;
    APPLE_PASS_TYPE_ID?: string;
    APPLE_TEAM_ID?: string;
    APPLE_PASS_CERT?: string;
    /** mTLS binding with the Pass Type ID certificate, for Apple Wallet update pushes. */
    APPLE_APNS?: Fetcher;
    /** Cloudflare Images: converts pictures to PNG for Apple Wallet passes. */
    IMAGES?: ImagesBinding;
  }
}
