export type LowervibeEmailTemplateId =
  | 'otp_verification'
  | 'welcome_listener'
  | 'password_reset'
  | 'login_alert'
  | 'artist_status'
  | 'artist_verified'
  | 'monetization_status'
  | 'payout_update'
  | 'new_release_alert'
  | 'comeback_digest'
  | 'playlist_shared'
  | 'support_contact'
  | 'platform_announcement';

export type AuthEmailTemplateId =
  | 'otp_verification'
  | 'welcome_listener'
  | 'password_reset'
  | 'login_alert';

export interface AuthEmailCustomization {
  eyebrow: string;
  subject: string;
  headline: string;
  introText: string;
  ctaLabel: string;
  securityNote: string;
  footerNote: string;
  accentHex: string;
}

export type AuthEmailTemplatesConfig = Record<AuthEmailTemplateId, AuthEmailCustomization>;

export interface EmailMetaRow {
  label: string;
  value: string;
}

export interface EmailHighlightItem {
  title: string;
  subtitle?: string;
  url?: string;
}

export interface LowervibeEmailTemplateInput {
  templateId: LowervibeEmailTemplateId;
  recipientName?: string;
  recipientEmail?: string;
  language?: 'en' | 'ny';
  origin?: string;
  eyebrow?: string;
  subject?: string;
  preheader?: string;
  headline?: string;
  bodyParagraphs?: string[];
  code?: string;
  codeExpiresMinutes?: number;
  ctaLabel?: string;
  ctaUrl?: string;
  secondaryCtaLabel?: string;
  secondaryCtaUrl?: string;
  artworkUrl?: string;
  metaRows?: EmailMetaRow[];
  highlights?: EmailHighlightItem[];
  footerNote?: string;
  securityNote?: string;
  accentHex?: string;
  firebasePlaceholderMode?: boolean;
  // Service-specific convenience fields
  artistName?: string;
  senderName?: string;
  supportCategory?: string;
  subjectLine?: string;
  messageBody?: string;
  otpCode?: string;
  amountLabel?: string;
  status?: string;
  reason?: string;
  trackTitle?: string;
  genre?: string;
  durationText?: string;
  collectionName?: string;
  collectionReason?: string;
  amountMwk?: number;
  netAmountMwk?: number;
  payoutToken?: string;
  txRef?: string;
  payoutMethodLabel?: string;
  slotLabel?: string;
  // Login detector convenience fields
  loginDevice?: string;
  loginBrowser?: string;
  loginLocation?: string;
  loginMethod?: string;
  loginTime?: string;
  isSecurityAlert?: boolean;
}

export interface RenderedLowervibeEmail {
  templateId: LowervibeEmailTemplateId;
  subject: string;
  preheader: string;
  html: string;
  text: string;
}

const DEFAULT_ORIGIN = 'https://lowervibemusic.web.app';

export function escapeEmailHtml(value: unknown): string {
  const str = String(value ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/`/g, '&#96;');
}

export function sanitizeEmailActionUrl(rawUrl: unknown, origin: string = DEFAULT_ORIGIN): string {
  const safeOrigin = /^https?:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin.trim())
    ? origin.trim().replace(/\/$/, '')
    : DEFAULT_ORIGIN;
  const val = String(rawUrl ?? '').trim();
  if (!val) return safeOrigin;
  if (val.startsWith('/')) {
    return `${safeOrigin}${val}`;
  }
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return safeOrigin;
  }
  return safeOrigin;
}

function sanitizeOptionalArtworkUrl(rawUrl: unknown, origin: string): string | null {
  const val = String(rawUrl ?? '').trim();
  if (!val || val.startsWith('data:')) return null;
  if (val.startsWith('/')) {
    const base = /^https?:\/\//i.test(origin) ? origin.replace(/\/$/, '') : DEFAULT_ORIGIN;
    return `${base}${val}`;
  }
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

const DEFAULT_ACCENT_HEX = '#84CC16';

export function sanitizeHexColor(raw: unknown, fallback: string = DEFAULT_ACCENT_HEX): string {
  const candidate = String(raw ?? '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(candidate)) {
    return candidate.toUpperCase();
  }
  return fallback;
}

function getContrastingTextColor(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#0A0D0A';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance >= 0.58 ? '#0A0D0A' : '#FFFFFF';
}

export const DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS: AuthEmailTemplatesConfig = {
  otp_verification: {
    eyebrow: 'Verification Code',
    subject: 'Your LOWERVIBE verification code',
    headline: 'Confirm your email address',
    introText:
      'Enter this 6-digit security code inside LOWERVIBE to finish verifying your account and keep your library synced across devices.',
    ctaLabel: 'Open LOWERVIBE',
    securityNote:
      'Never share this security code with anyone. If you did not create a LOWERVIBE account, you can safely ignore this message.',
    footerNote:
      'LOWERVIBE Music · Nsanje Boma, Malawi · Account Security',
    accentHex: '#C6FF4A',
  },
  welcome_listener: {
    eyebrow: 'Account Active',
    subject: 'Welcome to LOWERVIBE Music, {name}',
    headline: 'Your account is verified and ready',
    introText:
      'Stream independent Malawian and African artists, follow creators you love, save tracks offline, and sync playlists seamlessly.',
    ctaLabel: 'Start Listening',
    securityNote:
      'You received this confirmation because your email address was verified on LOWERVIBE.',
    footerNote:
      'LOWERVIBE Music · Nsanje Boma, Malawi · Independent Music Platform',
    accentHex: '#C6FF4A',
  },
  password_reset: {
    eyebrow: 'Password Security',
    subject: 'Reset your LOWERVIBE password',
    headline: 'Choose a new password',
    introText:
      'We received a request to reset the password for your LOWERVIBE account. Select the button below to choose a fresh password.',
    ctaLabel: 'Reset Password',
    securityNote:
      'For your protection, password reset access expires automatically and works only once. If you did not request this change, ignore this email—your account remains secure.',
    footerNote:
      'LOWERVIBE Music · Nsanje Boma, Malawi · Account Security',
    accentHex: '#C6FF4A',
  },
  login_alert: {
    eyebrow: 'Login Detector',
    subject: 'New sign-in detected on your LOWERVIBE account',
    headline: 'We noticed a new sign-in',
    introText:
      'Your LOWERVIBE account was just accessed from a device or browser we have not seen before. Confirm the sign-in details below.',
    ctaLabel: 'Review Security & Sessions',
    securityNote:
      'If this was you, no action is needed. If you do not recognize this device or location, open Account Security immediately and change your password.',
    footerNote:
      'LOWERVIBE Security · Automatic Sign-In Protection',
    accentHex: '#C6FF4A',
  },
};

function clampText(val: unknown, maxLen: number, fallback: string): string {
  const s = typeof val === 'string' ? val.trim() : '';
  return s ? s.slice(0, maxLen) : fallback;
}

export function sanitizeAuthEmailCustomization(
  templateId: AuthEmailTemplateId,
  raw: unknown
): AuthEmailCustomization {
  const defaults = DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS[templateId];
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    eyebrow: clampText(obj.eyebrow, 60, defaults.eyebrow),
    subject: clampText(obj.subject, 160, defaults.subject),
    headline: clampText(obj.headline, 160, defaults.headline),
    introText: clampText(obj.introText, 900, defaults.introText),
    ctaLabel: clampText(obj.ctaLabel, 60, defaults.ctaLabel),
    securityNote: clampText(obj.securityNote, 400, defaults.securityNote),
    footerNote: clampText(obj.footerNote, 240, defaults.footerNote),
    accentHex: sanitizeHexColor(obj.accentHex, defaults.accentHex),
  };
}

export function sanitizeAuthEmailTemplatesConfig(raw: unknown): AuthEmailTemplatesConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    otp_verification: sanitizeAuthEmailCustomization('otp_verification', obj.otp_verification),
    welcome_listener: sanitizeAuthEmailCustomization('welcome_listener', obj.welcome_listener),
    password_reset: sanitizeAuthEmailCustomization('password_reset', obj.password_reset),
    login_alert: sanitizeAuthEmailCustomization('login_alert', obj.login_alert),
  };
}

function resolveDefaults(input: LowervibeEmailTemplateInput) {
  const isNy = input.language === 'ny';
  const origin = input.origin || DEFAULT_ORIGIN;
  const name = (input.recipientName || input.artistName || (isNy ? 'Womvera' : 'Listener')).trim();
  const track = (input.trackTitle || '').trim();
  const artist = (input.artistName || '').trim();
  const status = (input.status || '').trim().toLowerCase();

  let eyebrow = input.eyebrow || 'LOWERVIBE';
  let subject = input.subject || input.subjectLine || '';
  let preheader = input.preheader || '';
  let headline = input.headline || '';
  let bodyParagraphs: string[] = Array.isArray(input.bodyParagraphs)
    ? [...input.bodyParagraphs]
    : input.messageBody
    ? [input.messageBody]
    : [];
  let ctaLabel = input.ctaLabel || '';
  let ctaUrl = input.ctaUrl || '/';
  let secondaryCtaLabel = input.secondaryCtaLabel || '';
  let secondaryCtaUrl = input.secondaryCtaUrl || '';
  const metaRows: EmailMetaRow[] = Array.isArray(input.metaRows) ? [...input.metaRows] : [];
  const highlights: EmailHighlightItem[] = Array.isArray(input.highlights) ? [...input.highlights] : [];

  let securityNote = input.securityNote || '';
  const accentHex = sanitizeHexColor(input.accentHex, '#C6FF4A');
  const accentContrast = getContrastingTextColor(accentHex);

  switch (input.templateId) {
    case 'otp_verification': {
      const mins = input.codeExpiresMinutes || 10;
      const effectiveOtp = (input.code || input.otpCode || '').trim();
      eyebrow =
        input.eyebrow ||
        (isNy ? 'Nambala Yachitetezo' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.otp_verification.eyebrow);
      subject =
        subject ||
        (effectiveOtp && !input.firebasePlaceholderMode
          ? isNy
            ? `${effectiveOtp} ndi nambala yanu ya LOWERVIBE`
            : `${effectiveOtp} is your LOWERVIBE verification code`
          : isNy
          ? 'Tsimikizirani imelo yanu pa LOWERVIBE'
          : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.otp_verification.subject);
      preheader =
        preheader ||
        (effectiveOtp && !input.firebasePlaceholderMode
          ? isNy
            ? `Nambala yanu ndi ${effectiveOtp}. Itha ntchito pakatha mphindi ${mins}.`
            : `Use code ${effectiveOtp} inside LOWERVIBE. Expires in ${mins} minutes.`
          : isNy
          ? 'Tsimikizirani akaunti yanu ya LOWERVIBE.'
          : 'Confirm your LOWERVIBE email address.');
      headline =
        headline ||
        (isNy ? 'Tsimikizirani imelo yanu' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.otp_verification.headline);
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          input.firebasePlaceholderMode
            ? isNy
              ? 'Moni, dinani batani lili m’munsiyi kuti mutsimikizire imelo yanu ndikuyamba kugwiritsa ntchito LOWERVIBE.'
              : 'Hello, select the button below to confirm your email address and activate your LOWERVIBE account.'
            : isNy
            ? `Moni ${name}, lowetsani nambala ya chitetezo ili m’munsiyi kuti mutsimikizire akaunti yanu ya LOWERVIBE.`
            : `Hi ${name}, ${DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.otp_verification.introText}`,
        ];
      }
      if (metaRows.length === 0) {
        metaRows.push({
          label: isNy ? 'Akaunti' : 'Account',
          value: input.firebasePlaceholderMode
            ? '%EMAIL%'
            : input.recipientEmail || (isNy ? 'Womvera' : 'LOWERVIBE Member'),
        });
        if (input.firebasePlaceholderMode) {
          metaRows.push({
            label: isNy ? 'Pulatifomu' : 'Platform',
            value: '%APP_NAME%',
          });
        } else {
          metaRows.push({
            label: isNy ? 'Nthawi Yokhala' : 'Code Lifetime',
            value: isNy ? `Mphindi ${mins}` : `${mins} minutes`,
          });
        }
      }
      ctaLabel =
        ctaLabel ||
        (input.firebasePlaceholderMode
          ? isNy
            ? 'Tsimikizirani Imelo'
            : 'Verify Email Address'
          : isNy
          ? 'Tsegulani LOWERVIBE'
          : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.otp_verification.ctaLabel);
      securityNote =
        securityNote ||
        (isNy
          ? 'Musagawire nambalayi ndi aliyense. Ngati simunapange akaunti ya LOWERVIBE, nyalanyazani imeloyi.'
          : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.otp_verification.securityNote);
      break;
    }

    case 'welcome_listener': {
      eyebrow =
        input.eyebrow ||
        (isNy ? 'Akaunti Yavomerezedwa' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.welcome_listener.eyebrow);
      subject =
        subject ||
        (isNy ? 'Takulandirani ku LOWERVIBE Music, {name}' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.welcome_listener.subject);
      preheader =
        preheader ||
        (isNy
          ? 'Mverani nyimbo popanda intaneti, mawu ogwirizana, ndi ma albamu.'
          : 'Your account is active—stream independent releases and save tracks offline.');
      headline = (
        headline ||
        (isNy ? `Takulandirani, ${name}` : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.welcome_listener.headline)
      ).replace(/\{name\}/g, name);
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          isNy
            ? 'Akaunti yanu ya LOWERVIBE yakonzeka. Tsopano mutha kusunga nyimbo kuti muzimvera popanda ma bando, kutsatira oimba am’dziko muno, ndikupanga mindandanda yanu.'
            : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.welcome_listener.introText,
        ];
      }
      if (metaRows.length === 0 && input.recipientEmail) {
        metaRows.push({
          label: isNy ? 'Imelo Yanu' : 'Verified Email',
          value: input.recipientEmail,
        });
      }
      ctaLabel =
        ctaLabel ||
        (isNy ? 'Yambani Kumvera' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.welcome_listener.ctaLabel);
      ctaUrl = input.ctaUrl || '/discover';
      securityNote =
        securityNote ||
        (isNy
          ? 'Mwalandira uthengawu chifukwa mwalembetsa akaunti pa LOWERVIBE.'
          : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.welcome_listener.securityNote);
      break;
    }

    case 'password_reset': {
      eyebrow =
        input.eyebrow ||
        (isNy ? 'Chitetezo cha Mawu Achinsinsi' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.password_reset.eyebrow);
      subject =
        subject ||
        (isNy
          ? 'Bwezeretsani mawu achinsinsi anu a LOWERVIBE'
          : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.password_reset.subject);
      preheader =
        preheader ||
        (isNy
          ? 'Dinani batani ili kuti musankhe mawu achinsinsi atsopano.'
          : 'Use the secure button inside to set a new password for your LOWERVIBE account.');
      headline =
        headline ||
        (isNy ? 'Sankhani mawu achinsinsi atsopano' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.password_reset.headline);
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          isNy
            ? `Moni ${name}, talandira pempho lobwezeretsa mawu achinsinsi a akaunti yanu ya LOWERVIBE. Dinani batani lili m’munsiyi kuti mukhazikitse mawu achinsinsi atsopano.`
            : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.password_reset.introText,
        ];
      }
      if (metaRows.length === 0) {
        metaRows.push({
          label: isNy ? 'Akaunti' : 'Account',
          value: input.firebasePlaceholderMode
            ? '%EMAIL%'
            : input.recipientEmail || name,
        });
        metaRows.push({
          label: input.firebasePlaceholderMode
            ? isNy
              ? 'Pulatifomu'
              : 'Platform'
            : isNy
            ? 'Nthawi'
            : 'Requested',
          value: input.firebasePlaceholderMode ? '%APP_NAME%' : new Date().toUTCString().replace(' GMT', ' UTC'),
        });
      }
      ctaLabel =
        ctaLabel ||
        (isNy ? 'Bwezeretsani Mawu Achinsinsi' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.password_reset.ctaLabel);
      ctaUrl = input.ctaUrl || '/forgot-password';
      securityNote =
        securityNote ||
        (isNy
          ? 'Ulalowu umagwira ntchito kamodzi kokha. Ngati simunapemphe kusintha mawu achinsinsi, nyalanyazani imeloyi ndipo akaunti yanu ikhala yotetezeka.'
          : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.password_reset.securityNote);
      break;
    }

    case 'login_alert': {
      eyebrow =
        input.eyebrow ||
        (isNy ? 'Chenjezo la Chitetezo' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.login_alert.eyebrow);
      subject =
        subject ||
        (isNy
          ? `Kulowa kwatsopano kwapezeka pa akaunti yanu ya LOWERVIBE`
          : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.login_alert.subject);
      preheader =
        preheader ||
        (isNy
          ? `Kulowa kwatsopano kuchokera ku ${input.loginDevice || 'foni kapena kompyuta yatsopano'}.`
          : `New sign-in on ${input.loginDevice || 'an unrecognized device'}. Check your activity.`);
      headline =
        headline ||
        (isNy ? 'Tazindikira kulowa kwatsopano' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.login_alert.headline);
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          isNy
            ? `Moni ${name}, akaunti yanu ya LOWERVIBE yatsegulidwa kuchokera pa chipangizo chatsopano. Onani zambiri pansipa:`
            : `Hi ${name}, ${DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.login_alert.introText}`,
        ];
      }
      if (metaRows.length === 0) {
        if (input.recipientEmail) {
          metaRows.push({ label: isNy ? 'Akaunti' : 'Account', value: input.recipientEmail });
        }
        metaRows.push({
          label: isNy ? 'Chipangizo' : 'Device',
          value: input.loginDevice || 'Web Browser Session',
        });
        if (input.loginBrowser) {
          metaRows.push({ label: isNy ? 'Msakatuli' : 'Browser', value: input.loginBrowser });
        }
        metaRows.push({
          label: isNy ? 'Malo / IP' : 'Location / IP',
          value: input.loginLocation || 'Unrecognized Network',
        });
        if (input.loginMethod) {
          metaRows.push({ label: isNy ? 'Njira Yolowera' : 'Sign-in Method', value: input.loginMethod });
        }
        metaRows.push({
          label: isNy ? 'Nthawi' : 'Time',
          value: input.loginTime || new Date().toUTCString().replace(' GMT', ' UTC'),
        });
      }
      ctaLabel =
        ctaLabel ||
        (isNy ? 'Yang’anani Chitetezo' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.login_alert.ctaLabel);
      ctaUrl = input.ctaUrl || '/account';
      secondaryCtaLabel = input.secondaryCtaLabel || (isNy ? 'Sinthani Mawu Achinsinsi' : 'Reset Password');
      secondaryCtaUrl = input.secondaryCtaUrl || '/forgot-password';
      securityNote =
        securityNote ||
        (isNy
          ? 'Ngati anali inu, simukufunika kuchita kalikonse. Ngati simukudziwa chipangizochi, sinthani mawu achinsinsi anu nthawi yomweyo.'
          : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.login_alert.securityNote);
      break;
    }

    case 'artist_status': {
      const approved = status === 'approved';
      const rejected = status === 'rejected';
      eyebrow = isNy ? 'Situdiyo ya Oimba' : 'Creator Studio';
      subject =
        subject ||
        (approved
          ? isNy
            ? `Zikomo! Tsamba lanu la woimba (${artist || name}) lavomerezedwa`
            : `Approved: Welcome to LOWERVIBE Studio${artist ? `, ${artist}` : ''}`
          : rejected
          ? isNy
            ? 'Zosintha pa pempho lanu la woimba pa LOWERVIBE'
            : 'Update on your LOWERVIBE artist application'
          : isNy
          ? 'Pempho lanu la woimba lalandiridwa pa LOWERVIBE'
          : 'Your LOWERVIBE artist application is in review');
      headline =
        headline ||
        (approved
          ? isNy
            ? `Takulandirani ku Situdiyo, ${artist || name}`
            : `You are now live as an artist${artist ? `, ${artist}` : ''}`
          : rejected
          ? isNy
            ? 'Pempho likufuna kuwonedwanso'
            : 'Application needs updates before approval'
          : isNy
          ? 'Pempho lanu likuyang’aniridwa'
          : 'We received your artist creator request');
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          approved
            ? isNy
              ? 'Tsamba lanu la woimba latsegulidwa. Tsopano mutha kukweza nyimbo, ma EP ndi ma albamu, kuwonjezera mawu a LRC, ndi kuyang’ana omvera anu nthawi yomweyo.'
              : 'Your creator page is active. You can now publish singles, EPs, and full albums, sync LRC lyrics to your beat, and monitor real listener analytics.'
            : rejected
            ? isNy
              ? `Pempho lanu silinavomerezedwe pakadali pano.${input.reason ? ` Chifukwa: ${input.reason}` : ''} Mutha kukonza zambiri zanu ndikuyesanso.`
              : `Your application could not be approved yet.${input.reason ? ` Note: ${input.reason}` : ''} You can update your profile details and apply again.`
            : isNy
            ? 'Zikomo chifukwa cholemba kuti mukhale woimba pa LOWERVIBE. Gulu lathu lidzayang’ana zambiri zanu posachedwa.'
            : 'Thank you for applying to LOWERVIBE Creator Studio. We are reviewing your rights declaration and profile details.',
        ];
      }
      if (artist) metaRows.push({ label: isNy ? 'Dzina la Woimba' : 'Artist Profile', value: artist });
      if (input.status) metaRows.push({ label: isNy ? 'Mkhalidwe' : 'Status', value: input.status.toUpperCase() });
      ctaLabel = ctaLabel || (approved ? (isNy ? 'Tsegulani Situdiyo' : 'Open Artist Studio') : (isNy ? 'Onani Situdiyo' : 'View Application'));
      ctaUrl = input.ctaUrl || '/artistcreator';
      break;
    }

    case 'artist_verified': {
      eyebrow = isNy ? 'Chizindikiro Chovomerezeka' : 'Verified Creator';
      subject = subject || (isNy ? `Ndinu Ovomerezedwa tsopano pa LOWERVIBE${artist ? ` — ${artist}` : ''}` : `Verified Badge Issued${artist ? ` for ${artist}` : ''} — LOWERVIBE`);
      headline = headline || (isNy ? 'Chizindikiro cha Verified chavomerezedwa' : 'Your Verified Badge is now live');
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          isNy
            ? `Zikomo ${artist || name}! Mwafika pa zoyenera za oimba ndipo mbiri yanu tsopano ikuwonetsa baji ya Verified.`
            : `Congratulations ${artist || name}! Your catalog and listener milestones unlocked the official Verified artist badge across all pages and share cards.`,
        ];
      }
      ctaLabel = ctaLabel || (isNy ? 'Onani Tsamba Lanu' : 'View Artist Profile');
      ctaUrl = input.ctaUrl || '/artistcreator';
      break;
    }

    case 'monetization_status': {
      const approved = status === 'approved';
      eyebrow = isNy ? 'Malipiro a Oimba' : 'Creator Monetization';
      subject =
        subject ||
        (approved
          ? isNy
            ? 'Malipiro a nyimbo zanu avomerezedwa pa LOWERVIBE'
            : `Monetization Approved${artist ? ` for ${artist}` : ''} — LOWERVIBE`
          : isNy
          ? 'Zosintha pa malipiro a woimba pa LOWERVIBE'
          : 'Update on your LOWERVIBE monetization status');
      headline =
        headline ||
        (approved
          ? isNy
            ? 'Malipiro atsegulidwa pa akaunti yanu'
            : 'Creator monetization is active'
          : isNy
          ? 'Zambiri za malipiro zikusinthidwa'
          : 'Monetization status updated');
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          approved
            ? isNy
              ? 'Mutha tsopano kulumikiza Airtel Money, TNM Mpamba, kapena USDT ndikutenga ndalama zomwe mwapeza kuchokera ku kuwerengedwa kwenikweni.'
              : 'You can now connect Airtel Money, TNM Mpamba, or USDT payout accounts and request MWK withdrawals in Studio -> Withdrawals.'
            : input.reason ||
              (isNy
                ? 'Chonde pitani ku Situdiyo kuti muwone zofunikira kapena ndemanga za oyang’anira.'
                : 'Open Artist Studio to review monetization criteria and administrator notes.'),
        ];
      }
      ctaLabel = ctaLabel || (isNy ? 'Pitani ku Malipiro' : 'Open Studio Withdrawals');
      ctaUrl = input.ctaUrl || '/artistcreator?tab=withdrawals';
      break;
    }

    case 'payout_update': {
      const paid = status === 'paid';
      const failed = status === 'failed';
      const amountDisplay =
        input.amountLabel ||
        `${Number(input.netAmountMwk || input.amountMwk || 0).toLocaleString()} MWK`;
      eyebrow = isNy ? 'Malipiro a MWK' : 'LOWERVIBE Payouts';
      subject =
        subject ||
        (paid
          ? isNy
            ? `Ndalama zatumizidwa (${amountDisplay})`
            : `Payout Paid: ${amountDisplay}`
          : failed
          ? isNy
            ? 'Pempho la malipiro silinatheke'
            : 'Action needed: Payout request could not settle'
          : isNy
          ? 'Pempho lanu la malipiro lalandiridwa'
          : `Payout Request Received${input.payoutToken ? ` (${input.payoutToken})` : ''}`);
      headline =
        headline ||
        (paid
          ? isNy
            ? 'Malipiro anu atumizidwa'
            : 'Your withdrawal has been paid'
          : failed
          ? isNy
            ? 'Pempho la malipiro lalephera'
            : 'Your payout could not be completed'
          : isNy
          ? 'Pempho la malipiro likukonzedwa'
          : 'Your payout settlement is queued');
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          paid
            ? isNy
              ? `Ndalama zanu za ${amountDisplay} zatumizidwa ku ${input.payoutMethodLabel || 'akaunti yanu'}.`
              : `Your net disbursement of ${amountDisplay} has been settled to ${input.payoutMethodLabel || 'your payout destination'}.`
            : failed
            ? isNy
              ? `Sitikanatha kutumiza malipiro anu.${input.reason ? ` Chifukwa: ${input.reason}` : ''}`
              : `We could not complete your payout request.${input.reason ? ` Reason: ${input.reason}` : ''}`
            : isNy
            ? 'Pempho lanu lalowa m’ndandanda wa malipiro ndipo lili ndi chizindikiro chotsimikizira.'
            : 'Your withdrawal request has been verified against your real play ledger and queued for settlement.',
        ];
      }
      if (input.amountLabel || input.netAmountMwk || input.amountMwk) {
        metaRows.push({ label: isNy ? 'Ndalama' : 'Net Payout', value: amountDisplay });
      }
      if (input.payoutToken) metaRows.push({ label: isNy ? 'Chizindikiro' : 'Payout Token', value: input.payoutToken });
      if (input.txRef) metaRows.push({ label: isNy ? 'Nambala ya TX' : 'Reference', value: input.txRef });
      if (input.payoutMethodLabel) metaRows.push({ label: isNy ? 'Njira' : 'Method', value: input.payoutMethodLabel });
      ctaLabel = ctaLabel || (isNy ? 'Onani Mbiri ya Malipiro' : 'View Payout History');
      ctaUrl = input.ctaUrl || '/artistcreator?tab=withdrawals';
      break;
    }

    case 'new_release_alert': {
      eyebrow = isNy ? 'Nyimbo Yatsopano' : 'New Music Drop';
      subject =
        subject ||
        (track
          ? isNy
            ? `Nyimbo Yatsopano: "${track}" — ${artist || 'LOWERVIBE'}`
            : `New Drop: "${track}"${artist ? ` by ${artist}` : ''} on LOWERVIBE`
          : isNy
          ? 'Nyimbo zatsopano zafika pa LOWERVIBE'
          : 'New release waiting on LOWERVIBE');
      headline = headline || (track ? `"${track}"` : isNy ? 'Nyimbo Yatsopano Yafika' : 'Fresh Sound Just Landed');
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          isNy
            ? `${artist || 'Woimba wanu'} watulutsa nyimbo yatsopano${track ? ` yotchedwa "${track}"` : ''}. Lowani mumvere kapena musunge kuti muzimvera popanda intaneti.`
            : `${artist || 'An artist you follow'} just dropped${track ? ` "${track}"` : ' a new release'} on LOWERVIBE. Stream it now or download for offline listening.`,
        ];
      }
      ctaLabel = ctaLabel || (isNy ? 'Mverani Tsopano' : 'Stream Release');
      break;
    }

    case 'comeback_digest': {
      const slot = input.slotLabel || (isNy ? 'Zokumbukira za Lero' : 'Your Daily Mix');
      eyebrow = isNy ? 'Nyimbo Zanu za Lero' : 'Fresh For You';
      subject =
        subject ||
        (track
          ? isNy
            ? `${slot}: "${track}"${artist ? ` ya ${artist}` : ''} ikukuyembekezerani`
            : `${slot}: "${track}"${artist ? ` by ${artist}` : ''} is waiting on LOWERVIBE`
          : isNy
          ? 'Bwererani mumvere nyimbo zanu za lero pa LOWERVIBE'
          : 'Come back to LOWERVIBE — fresh tracks are queued for you');
      headline =
        headline ||
        (track
          ? isNy
            ? `Moni ${name}, mverani "${track}" tsopano`
            : `Hey ${name}, "${track}" is ready to play`
          : isNy
          ? `Moni ${name}, pitilizani kumvera`
          : `Hey ${name}, fresh sounds are waiting`);
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          track
            ? isNy
              ? `Nyimbo zatsopano zam’mawa ndi za usiku pamodzi ndi "${track}"${artist ? ` ya ${artist}` : ''} zakukonzerani pa LOWERVIBE. Dinani batani ili kuti mumvere tsopano.`
              : `Your personalized mix and featured pick "${track}"${artist ? ` by ${artist}` : ''} are warmed up and ready on LOWERVIBE. Press play anytime—even offline after saving.`
            : isNy
            ? 'Nyimbo zatsopano zam’mawa ndi za usiku, mindandanda yosankhidwa, ndi ma albamu am’dera lanu zakukonzerani lero.'
            : 'Fresh independent tracks, community playlists, and your morning-to-night rotation are synced and ready whenever you press play.',
        ];
      }
      if (track && metaRows.length === 0) {
        metaRows.push({ label: isNy ? 'Nyimbo' : 'Featured Pick', value: track });
        if (artist) metaRows.push({ label: isNy ? 'Woimba' : 'Artist', value: artist });
        if (input.genre) metaRows.push({ label: isNy ? 'Mtundu' : 'Genre', value: input.genre });
        if (input.durationText) metaRows.push({ label: isNy ? 'Utali' : 'Duration', value: input.durationText });
      }
      ctaLabel = ctaLabel || (isNy ? 'Tsegulani & Mverani' : 'Listen on LOWERVIBE');
      ctaUrl = input.ctaUrl || '/';
      securityNote =
        securityNote ||
        (isNy
          ? 'Mutha kusintha kapena kuyimitsa mauthenga a chikumbutso nthawi iliyonse mu Akaunti -> Chidziwitso.'
          : 'Manage your reminder frequency or unsubscribe anytime in Account -> Notifications.');
      break;
    }

    case 'playlist_shared': {
      const col = input.collectionName || input.trackTitle || (isNy ? 'Mndandanda wa Nyimbo' : 'LOWERVIBE Collection');
      eyebrow = isNy ? 'Mndandanda Wosankhidwa' : 'Playlist & Collection';
      subject = subject || `${col} — LOWERVIBE`;
      headline = headline || col;
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          input.collectionReason ||
            (isNy
              ? `Mverani "${col}" pa LOWERVIBE — zosankha zam’ndandanda weniweni zokhala ndi nyimbo zosiyanasiyana.`
              : `Explore "${col}" on LOWERVIBE — curated from live catalog tracks and ready for uninterrupted listening or offline sync.`),
        ];
      }
      if (input.collectionReason && bodyParagraphs[0] !== input.collectionReason) {
        metaRows.push({ label: isNy ? 'Cholinga' : 'Collection Purpose', value: input.collectionReason });
      }
      ctaLabel = ctaLabel || (isNy ? 'Onani Mndandanda' : 'Listen to Collection');
      break;
    }

    case 'support_contact': {
      eyebrow = isNy ? 'Thandizo la LOWERVIBE' : 'Support Desk';
      subject = subject || (isNy ? 'Uthenga wanu walandiridwa ku LOWERVIBE Support' : 'Support message received — LOWERVIBE');
      headline = headline || (isNy ? 'Takulandirani, uthenga wanu wafika' : 'We received your message');
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          isNy
            ? `Zikomo ${name} chifukwa chotilembera. Gulu lathu la ku Nsanje Boma likuyang’ana nkhani yanu ndipo tidzakuyankhani posachedwa.`
            : `Thanks for reaching out, ${name}. Our team has logged your request and will follow up directly at ${input.recipientEmail || 'your email'}.`,
        ];
      }
      if (input.senderName) metaRows.push({ label: isNy ? 'Wotumiza' : 'Sender', value: input.senderName });
      if (input.supportCategory) metaRows.push({ label: isNy ? 'Gulu' : 'Category', value: input.supportCategory });
      if (input.reason) metaRows.push({ label: isNy ? 'Nkhani' : 'Summary', value: input.reason });
      ctaLabel = ctaLabel || (isNy ? 'Pitani ku Akaunti' : 'Open Account Settings');
      ctaUrl = input.ctaUrl || '/account';
      break;
    }

    case 'platform_announcement':
    default: {
      eyebrow = isNy ? 'Chidziwitso cha LOWERVIBE' : 'Platform Update';
      subject = subject || (isNy ? 'Uthenga wochokera ku LOWERVIBE' : 'Platform Update from LOWERVIBE');
      headline = headline || (isNy ? 'Zatsopano pa LOWERVIBE' : 'What is new on LOWERVIBE');
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          isNy
            ? 'Lowani mu pulatifomu kuti muwone nyimbo zatsopano, ma albamu, ndi zosonkhanitsa za omvera.'
            : 'Open LOWERVIBE to discover new independent releases, album packs, and live community playlists.',
        ];
      }
      ctaLabel = ctaLabel || (isNy ? 'Tsegulani LOWERVIBE' : 'Explore LOWERVIBE');
      break;
    }
  }

  preheader = preheader || bodyParagraphs[0] || headline;
  const safeCtaUrl = input.firebasePlaceholderMode
    ? '%LINK%'
    : sanitizeEmailActionUrl(ctaUrl, origin);
  const safeSecondaryUrl =
    input.firebasePlaceholderMode || !secondaryCtaUrl
      ? null
      : sanitizeEmailActionUrl(secondaryCtaUrl, origin);
  const safeArtwork = sanitizeOptionalArtworkUrl(input.artworkUrl, origin);

  const applyTokens = (str: string): string => {
    if (!str) return '';
    if (input.firebasePlaceholderMode) {
      return str.replace(/\{name\}/g, isNy ? 'Womvera' : 'Listener');
    }
    return str.replace(/\{name\}/g, name);
  };

  return {
    isNy,
    origin,
    eyebrow: applyTokens(eyebrow),
    subject: applyTokens(subject),
    preheader: applyTokens(preheader),
    headline: applyTokens(headline),
    bodyParagraphs: bodyParagraphs.map(applyTokens),
    ctaLabel: applyTokens(ctaLabel),
    safeCtaUrl,
    secondaryCtaLabel: applyTokens(secondaryCtaLabel),
    safeSecondaryUrl,
    safeArtwork,
    metaRows,
    highlights,
    securityNote: applyTokens(securityNote),
    accentHex,
    accentContrast,
    footerNote: applyTokens(
      input.footerNote ||
        (isNy
          ? 'LOWERVIBE Music · Nsanje Boma, TA Ngabu, M1 Road, Malawi'
          : 'LOWERVIBE Music · Nsanje Boma, TA Ngabu, M1 Road, Malawi')
    ),
  };
}

export function renderLowervibeEmail(input: LowervibeEmailTemplateInput): RenderedLowervibeEmail {
  const data = resolveDefaults(input);
  const year = new Date().getFullYear();

  const effectiveCode = (input.code || input.otpCode || '').trim();
  const formattedCode = /^\d{6}$/.test(effectiveCode)
    ? `${effectiveCode.slice(0, 3)} ${effectiveCode.slice(3)}`
    : effectiveCode;

  // High-trust clean details table (light executive aesthetic — crisp in Gmail Web, Android, iOS, Outlook)
  const metaHtml =
    data.metaRows.length > 0
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0 0;background:#F7F9F6;border:1px solid #E3E8E0;border-radius:12px;">
          ${data.metaRows
            .map(
              (row, i) => `<tr>
                <td style="padding:11px 16px;font-size:12px;font-weight:600;color:#5D675E;border-top:${i === 0 ? 'none' : '1px solid #E3E8E0'};width:36%;vertical-align:top;">${escapeEmailHtml(row.label)}</td>
                <td style="padding:11px 16px;font-size:13px;font-weight:700;color:#111612;border-top:${i === 0 ? 'none' : '1px solid #E3E8E0'};word-break:break-word;">${escapeEmailHtml(row.value)}</td>
              </tr>`
            )
            .join('')}
        </table>`
      : '';

  const highlightsHtml =
    data.highlights.length > 0
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0 0;">
          ${data.highlights
            .slice(0, 5)
            .map((item) => {
              const itemUrl = item.url ? sanitizeEmailActionUrl(item.url, data.origin) : null;
              return `<tr>
                <td style="padding:12px 14px;background:#F7F9F6;border:1px solid #E3E8E0;border-radius:12px;">
                  <div style="font-size:14px;font-weight:700;color:#111612;">${escapeEmailHtml(item.title)}</div>
                  ${item.subtitle ? `<div style="font-size:12px;color:#5D675E;margin-top:3px;">${escapeEmailHtml(item.subtitle)}</div>` : ''}
                  ${itemUrl ? `<div style="margin-top:7px;"><a href="${escapeEmailHtml(itemUrl)}" style="font-size:12px;font-weight:700;color:#111612;text-decoration:underline;">${data.isNy ? 'Mverani tsopano' : 'Listen now'} &rarr;</a></div>` : ''}
                </td>
              </tr>
              <tr><td style="height:8px;"></td></tr>`;
            })
            .join('')}
        </table>`
      : '';

  const codeHtml = formattedCode
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:22px 0 4px;">
        <tr>
          <td style="padding:22px 18px;background:#0D120E;border-radius:14px;text-align:center;">
            <div style="font-size:10px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:0.18em;text-transform:uppercase;color:#A8B2A9;margin-bottom:10px;">
              ${data.isNy ? 'Nambala Yotsimikizira' : 'One-Time Verification Code'}
            </div>
            <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:34px;font-weight:800;letter-spacing:0.22em;color:${data.accentHex};line-height:1.2;">
              ${escapeEmailHtml(formattedCode)}
            </div>
            <div style="font-size:11px;color:#8E988F;margin-top:8px;">
              ${data.isNy ? 'Itha ntchito pakatha mphindi 10' : 'Valid for 10 minutes'}
            </div>
          </td>
        </tr>
      </table>`
    : '';

  const securityHtml = data.securityNote
    ? `<div style="margin:20px 0 0;padding:13px 15px;background:#F7F9F6;border:1px solid #DCE2D8;border-radius:10px;font-size:12px;line-height:1.6;color:#4B554C;">
        ${escapeEmailHtml(data.securityNote)}
      </div>`
    : '';

  const artworkHtml = data.safeArtwork
    ? `<div style="margin:0 0 20px;">
        <img src="${escapeEmailHtml(data.safeArtwork)}" alt="${escapeEmailHtml(data.headline)}" width="504" style="width:100%;max-width:504px;max-height:240px;object-fit:cover;border-radius:12px;display:block;border:1px solid #E3E8E0;" />
      </div>`
    : '';

  // Note: NO raw "Direct link: https://..." clutter in HTML body — clean primary button + optional secondary button only!
  const ctaHtml = data.ctaLabel
    ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0 4px;">
        <tr>
          <td style="border-radius:12px;background:${data.accentHex};">
            <a href="${escapeEmailHtml(data.safeCtaUrl)}" style="display:inline-block;padding:13px 24px;font-size:14px;font-weight:800;color:${data.accentContrast};text-decoration:none;border-radius:12px;">${escapeEmailHtml(data.ctaLabel)}</a>
          </td>
          ${
            data.safeSecondaryUrl && data.secondaryCtaLabel
              ? `<td style="width:10px;"></td>
                 <td style="border-radius:12px;border:1px solid #CBD4C7;background:#F7F9F6;">
                   <a href="${escapeEmailHtml(data.safeSecondaryUrl)}" style="display:inline-block;padding:13px 18px;font-size:13px;font-weight:700;color:#111612;text-decoration:none;border-radius:12px;">${escapeEmailHtml(data.secondaryCtaLabel)}</a>
                 </td>`
              : ''
          }
        </tr>
      </table>`
    : '';

  const bodyContentTable = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#F2F4F0" style="background-color:#F2F4F0;padding:28px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111612;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#FFFFFF" style="max-width:560px;background-color:#FFFFFF;border:1px solid #DCE2D8;border-radius:18px;overflow:hidden;box-shadow:0 6px 24px rgba(13,18,14,0.06);">
          <tr>
            <td bgcolor="#0D120E" style="padding:20px 28px;background-color:#0D120E;border-bottom:3px solid ${data.accentHex};">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="vertical-align:middle;">
                    <span style="display:inline-block;padding:5px 11px;border-radius:8px;background-color:${data.accentHex};color:${data.accentContrast};font-weight:900;font-size:12px;letter-spacing:0.12em;">LOWERVIBE</span>
                  </td>
                  <td align="right" style="vertical-align:middle;font-size:11px;font-weight:700;letter-spacing:0.08em;color:#D6DDD4;text-transform:uppercase;">
                    ${escapeEmailHtml(data.eyebrow)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:30px 28px 26px;">
              ${artworkHtml}
              <h1 style="margin:0 0 12px;font-size:22px;line-height:1.28;font-weight:800;color:#111612;letter-spacing:-0.015em;">${escapeEmailHtml(data.headline)}</h1>
              ${data.bodyParagraphs
                .map(
                  (p) =>
                    `<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#39423A;">${escapeEmailHtml(p)}</p>`
                )
                .join('')}
              ${codeHtml}
              ${metaHtml}
              ${highlightsHtml}
              ${ctaHtml}
              ${securityHtml}
            </td>
          </tr>
          <tr>
            <td bgcolor="#F7F9F6" style="padding:18px 28px;background-color:#F7F9F6;border-top:1px solid #E3E8E0;font-size:11px;line-height:1.6;color:#687369;">
              <div>${escapeEmailHtml(data.footerNote)}</div>
              <div style="margin-top:4px;">&copy; ${year} LOWERVIBE Media House &middot; Trusted Independent Music Platform</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>`;

  const html = input.firebasePlaceholderMode
    ? bodyContentTable
    : `<!doctype html>
<html lang="${data.isNy ? 'ny' : 'en'}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${escapeEmailHtml(data.subject)}</title>
</head>
<body style="margin:0;padding:0;background:#F2F4F0;color:#111612;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeEmailHtml(data.preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
  ${bodyContentTable}
</body>
</html>`;

  const textLines: string[] = [
    `LOWERVIBE — ${data.eyebrow}`,
    '',
    data.headline,
    '',
    ...data.bodyParagraphs,
  ];
  if (effectiveCode) {
    textLines.push('', `Verification Code: ${effectiveCode}`);
  }
  if (data.metaRows.length > 0) {
    textLines.push('', ...data.metaRows.map((m) => `${m.label}: ${m.value}`));
  }
  if (data.highlights.length > 0) {
    textLines.push(
      '',
      ...data.highlights.map((h) => `- ${h.title}${h.subtitle ? ` (${h.subtitle})` : ''}${h.url ? ` -> ${sanitizeEmailActionUrl(h.url, data.origin)}` : ''}`)
    );
  }
  textLines.push('', `${data.ctaLabel}: ${data.safeCtaUrl}`, '', data.securityNote, '', data.footerNote);

  return {
    templateId: input.templateId,
    subject: data.subject,
    preheader: data.preheader,
    html,
    text: textLines.filter((line) => line !== undefined).join('\n'),
  };
}
