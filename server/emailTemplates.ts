export type LowervibeEmailTemplateId =
  | 'otp_verification'
  | 'welcome_listener'
  | 'password_reset'
  | 'artist_status'
  | 'artist_verified'
  | 'monetization_status'
  | 'payout_update'
  | 'new_release_alert'
  | 'comeback_digest'
  | 'playlist_shared'
  | 'support_contact'
  | 'platform_announcement';

export type AuthEmailTemplateId = 'otp_verification' | 'welcome_listener' | 'password_reset';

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
  collectionName?: string;
  collectionReason?: string;
  amountMwk?: number;
  netAmountMwk?: number;
  payoutToken?: string;
  txRef?: string;
  payoutMethodLabel?: string;
  slotLabel?: string;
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

const DEFAULT_ACCENT_HEX = '#C6FF4A';

export function sanitizeHexColor(raw: unknown, fallback: string = DEFAULT_ACCENT_HEX): string {
  const candidate = String(raw ?? '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(candidate)) {
    return candidate.toUpperCase();
  }
  return fallback;
}

function getContrastingTextColor(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#080908';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance >= 0.56 ? '#080908' : '#FFFFFF';
}

export const DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS: AuthEmailTemplatesConfig = {
  otp_verification: {
    eyebrow: 'ACCOUNT VERIFICATION',
    subject: 'Verify your LOWERVIBE account',
    headline: 'Confirm your email to enter LOWERVIBE',
    introText:
      'Welcome to LOWERVIBE. Enter the 6-digit security code below or open the verification link to activate your account and sync playlists across devices.',
    ctaLabel: 'Verify Email Address',
    securityNote:
      'If you did not create a LOWERVIBE account, you can safely ignore this email—no changes will be made.',
    footerNote:
      'LOWERVIBE Media House · Nsanje Boma, Malawi · Independent Music Platform',
    accentHex: '#C6FF4A',
  },
  welcome_listener: {
    eyebrow: 'WELCOME TO LOWERVIBE',
    subject: 'Your LOWERVIBE account is ready — press play',
    headline: 'Welcome to the sound, {name}',
    introText:
      'Your LOWERVIBE account is active. Stream independent Malawian and African artists, follow your favorite creators, save tracks for zero-data offline listening, and build shared playlists.',
    ctaLabel: 'Open LOWERVIBE',
    securityNote:
      'You received this welcome note because an account was registered with this email address.',
    footerNote:
      'LOWERVIBE Media House · Nsanje Boma, Malawi · Independent Music Platform',
    accentHex: '#C6FF4A',
  },
  password_reset: {
    eyebrow: 'PASSWORD RESET',
    subject: 'Reset your LOWERVIBE password',
    headline: 'Create a new LOWERVIBE password',
    introText:
      'We received a request to reset the password for your LOWERVIBE account. Select the button below to choose a fresh password and regain access securely.',
    ctaLabel: 'Reset Password',
    securityNote:
      'For your protection, this reset link expires automatically and works once. If you did not request a reset, ignore this email and your current password remains unchanged.',
    footerNote:
      'LOWERVIBE Media House · Nsanje Boma, Malawi · Independent Music Platform',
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
  };
}

function resolveDefaults(input: LowervibeEmailTemplateInput) {
  const isNy = input.language === 'ny';
  const origin = input.origin || DEFAULT_ORIGIN;
  const name = (input.recipientName || input.artistName || (isNy ? 'Womvera wa LOWERVIBE' : 'LOWERVIBE Listener')).trim();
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
  const metaRows: EmailMetaRow[] = Array.isArray(input.metaRows) ? [...input.metaRows] : [];
  const highlights: EmailHighlightItem[] = Array.isArray(input.highlights) ? [...input.highlights] : [];

  let securityNote = input.securityNote || '';
  const accentHex = sanitizeHexColor(input.accentHex, DEFAULT_ACCENT_HEX);
  const accentContrast = getContrastingTextColor(accentHex);

  switch (input.templateId) {
    case 'otp_verification': {
      const mins = input.codeExpiresMinutes || 10;
      eyebrow =
        input.eyebrow ||
        (isNy ? 'CHITETEZO CHA LOWERVIBE' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.otp_verification.eyebrow);
      subject =
        subject ||
        (isNy ? 'Nambala Yanu Yotsimikizira pa LOWERVIBE' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.otp_verification.subject);
      preheader =
        preheader ||
        (isNy
          ? `Gwiritsani ntchito nambala ya manambala 6 mkati mwa mphindi ${mins}.`
          : `Confirm your LOWERVIBE account within ${mins} minutes.`);
      headline =
        headline ||
        (isNy ? 'Tsimikizirani imelo yanu' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.otp_verification.headline);
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          isNy
            ? `Moni ${name}, lowetsani nambala ya chitetezo ili m'munsiyi kuti mutsimikizire imelo yanu pa LOWERVIBE:`
            : `Hello ${name}, ${DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.otp_verification.introText}`,
        ];
      }
      if (metaRows.length === 0) {
        metaRows.push({
          label: isNy ? 'Akaunti' : 'Account',
          value:
            input.firebasePlaceholderMode
              ? '%EMAIL%'
              : input.recipientEmail || (isNy ? 'Womvera wa LOWERVIBE' : 'LOWERVIBE Member'),
        });
        metaRows.push({
          label: isNy ? 'Nthawi yokhala' : 'Expires in',
          value: isNy ? `Mphindi ${mins}` : `${mins} minutes`,
        });
      }
      ctaLabel =
        ctaLabel ||
        (isNy ? 'Tsegulani LOWERVIBE' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.otp_verification.ctaLabel);
      securityNote =
        securityNote ||
        (isNy
          ? 'Ngati simunapange akaunti ya LOWERVIBE, musadandaule—ingonyalanyazani imeloyi.'
          : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.otp_verification.securityNote);
      break;
    }

    case 'welcome_listener': {
      eyebrow =
        input.eyebrow ||
        (isNy ? 'TAKULANDIRANI KU LOWERVIBE' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.welcome_listener.eyebrow);
      subject =
        subject ||
        (isNy ? 'Takulandirani ku LOWERVIBE Music!' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.welcome_listener.subject);
      preheader =
        preheader ||
        (isNy
          ? 'Mverani nyimbo popanda intaneti, mawu ogwirizana (LRC), ndi ma albamu.'
          : 'Stream offline-ready music, synced LRC lyrics, and full album drops.');
      headline = (
        headline ||
        (isNy ? `Takulandirani, ${name}` : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.welcome_listener.headline)
      ).replace(/\{name\}/g, name);
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          isNy
            ? 'Akaunti yanu ya LOWERVIBE yakonzeka. Tsopano mukhoza kusunga nyimbo pafoni yanu kuti muzimvera popanda ma bando, kutsatira oimba am\'dziko muno ndi Africa, ndikupanga mindandanda yanu.'
            : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.welcome_listener.introText,
        ];
      }
      ctaLabel =
        ctaLabel ||
        (isNy ? 'Yambani Kumvera Tsopano' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.welcome_listener.ctaLabel);
      ctaUrl = input.ctaUrl || '/discover';
      securityNote =
        securityNote ||
        (isNy
          ? 'Mwalandira imeloyi chifukwa mwalembetsa akaunti yanu pa LOWERVIBE.'
          : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.welcome_listener.securityNote);
      break;
    }

    case 'password_reset': {
      eyebrow =
        input.eyebrow ||
        (isNy ? 'KUKONZANSO MAWU ACHINSINSI' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.password_reset.eyebrow);
      subject =
        subject ||
        (isNy
          ? 'Bwezeretsani mawu achinsinsi anu a LOWERVIBE'
          : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.password_reset.subject);
      preheader =
        preheader ||
        (isNy
          ? 'Dinani batani ili m\'munsiyi kuti mupange mawu achinsinsi atsopano pa akaunti yanu.'
          : 'Use the secure link inside to set a new password for your LOWERVIBE account.');
      headline =
        headline ||
        (isNy ? 'Pangani mawu achinsinsi atsopano' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.password_reset.headline);
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          isNy
            ? `Moni ${name}, talandira pempho lobwezeretsa mawu achinsinsi a akaunti yanu ya LOWERVIBE. Dinani batani lili m'munsiyi kuti musankhe mawu achinsinsi atsopano.`
            : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.password_reset.introText,
        ];
      }
      if (metaRows.length === 0) {
        metaRows.push({
          label: isNy ? 'Akaunti' : 'Account',
          value:
            input.firebasePlaceholderMode
              ? '%EMAIL%'
              : input.recipientEmail || name,
        });
        metaRows.push({
          label: isNy ? 'Pulatifomu' : 'Service',
          value: input.firebasePlaceholderMode ? '%APP_NAME%' : 'LOWERVIBE Auth',
        });
      }
      ctaLabel =
        ctaLabel ||
        (isNy ? 'Konzani Mawu Achinsinsi' : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.password_reset.ctaLabel);
      ctaUrl = input.ctaUrl || '/auth?mode=forgot_password';
      securityNote =
        securityNote ||
        (isNy
          ? 'Ulalowu umagwira ntchito kamodzi kokha. Ngati simunapemphe kusintha mawu achinsinsi, nyalanyazani imeloyi ndipo akaunti yanu ikhala yotetezeka.'
          : DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS.password_reset.securityNote);
      break;
    }

    case 'artist_status': {
      const approved = status === 'approved';
      const rejected = status === 'rejected';
      eyebrow = isNy ? 'SITUDIYO YA OIMBA' : 'LOWERVIBE CREATOR STUDIO';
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
          ? 'Pempho lanu likuyang\'aniridwa'
          : 'We received your artist creator request');
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          approved
            ? isNy
              ? 'Tsamba lanu la woimba latsegulidwa. Tsopano mutha kukweza nyimbo, ma EP ndi ma albamu, kuwonjezera mawu a LRC, ndi kuyang\'ana omvera anu nthawi yomweyo.'
              : 'Your creator page is active. You can now publish singles, EPs, and full albums, sync LRC lyrics to your beat, and monitor real listener analytics.'
            : rejected
            ? isNy
              ? `Pempho lanu silinavomerezedwe pakadali pano.${input.reason ? ` Chifukwa: ${input.reason}` : ''} Mutha kukonza zambiri zanu ndikuyesanso.`
              : `Your application could not be approved yet.${input.reason ? ` Note: ${input.reason}` : ''} You can update your profile details and apply again.`
            : isNy
            ? 'Zikomo chifukwa cholemba kuti mukhale woimba pa LOWERVIBE. Gulu lathu lidzayang\'ana zambiri zanu posachedwa.'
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
      eyebrow = isNy ? 'CHIZINDIKIRO CHOVOMEREZEKA' : 'VERIFIED CREATOR';
      subject = subject || (isNy ? `Ndinu Ovomerezedwa tsopano pa LOWERVIBE${artist ? ` — ${artist}` : ''}` : `Verified Badge Issued${artist ? ` for ${artist}` : ''} — LOWERVIBE`);
      headline = headline || (isNy ? 'Chizindikiro cha Verified chavomerezedwa' : 'Your Verified Badge is now live');
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          isNy
            ? `Zikomo ${artist || name}! Mwafika pa zoyenera za oimba ndipo mbiri yanu tsopano ikuwonetsa baji yakuda ya Verified.`
            : `Congratulations ${artist || name}! Your catalog and listener milestones unlocked the official Verified artist badge across all pages and share cards.`,
        ];
      }
      ctaLabel = ctaLabel || (isNy ? 'Onani Tsamba Lanu' : 'View Artist Profile');
      ctaUrl = input.ctaUrl || '/artistcreator';
      break;
    }

    case 'monetization_status': {
      const approved = status === 'approved';
      eyebrow = isNy ? 'MALIPIRO A OIMBA' : 'CREATOR MONETIZATION';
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
                ? 'Chonde pitani ku Situdiyo kuti muwone zofunikira kapena ndemanga za oyang\'anira.'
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
      eyebrow = isNy ? 'MALIPIRO A MWK' : 'LOWERVIBE PAYOUTS';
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
            ? 'Pempho lanu lalowa m\'ndandanda wa malipiro ndipo lili ndi chizindikiro chotsimikizira.'
            : 'Your withdrawal request has been verified against your real play ledger and queued for settlement.',
        ];
      }
      if (input.amountLabel || input.netAmountMwk || input.amountMwk) {
        metaRows.push({
          label: isNy ? 'Ndalama' : 'Net Payout',
          value: amountDisplay,
        });
      }
      if (input.payoutToken) metaRows.push({ label: isNy ? 'Chizindikiro' : 'Payout Token', value: input.payoutToken });
      if (input.txRef) metaRows.push({ label: isNy ? 'Nambala ya TX' : 'Reference', value: input.txRef });
      if (input.payoutMethodLabel) metaRows.push({ label: isNy ? 'Njira' : 'Method', value: input.payoutMethodLabel });
      ctaLabel = ctaLabel || (isNy ? 'Onani Mbiri ya Malipiro' : 'View Payout History');
      ctaUrl = input.ctaUrl || '/artistcreator?tab=withdrawals';
      break;
    }

    case 'new_release_alert': {
      eyebrow = isNy ? 'NYIMBO YATSOPANO' : 'NEW MUSIC DROP';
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
      const slot = input.slotLabel || (isNy ? 'Zokumbukira za Lero' : 'Daily Listening Recap');
      eyebrow = isNy ? 'BWERERANI PA LOWERVIBE' : 'LOWERVIBE COMEBACK PICK';
      subject =
        subject ||
        (track
          ? isNy
            ? `${slot}: "${track}" ikukuyembekezerani pa LOWERVIBE`
            : `${slot}: "${track}" is ready on LOWERVIBE`
          : isNy
          ? 'Nyimbo zanu za lero zikukuyembekezerani pa LOWERVIBE'
          : 'Come back to LOWERVIBE — Your curated mix is warmed up');
      headline = headline || (isNy ? `Moni ${name}, pitilizani kumvera` : `Hey ${name}, your sound is queued`);
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          isNy
            ? 'Nyimbo zatsopano zam\'mawa ndi za usiku, mindandanda yokhala ndi zithunzi zophatikizidwa, ndi ma albamu am\'dera lanu zakukonzerani lero.'
            : 'Fresh independent tracks, stacked community playlists, and your morning-to-night session picks are synced and ready whenever you press play.',
        ];
      }
      ctaLabel = ctaLabel || (isNy ? 'Tsegulani & Mverani' : 'Open & Press Play');
      ctaUrl = input.ctaUrl || '/';
      break;
    }

    case 'playlist_shared': {
      const col = input.collectionName || input.trackTitle || (isNy ? 'Mndandanda wa Nyimbo' : 'LOWERVIBE Collection');
      eyebrow = isNy ? 'MNDANDANDA WOSANKHIDWA' : 'PLAYLIST & COLLECTION';
      subject = subject || `${col} — LOWERVIBE`;
      headline = headline || col;
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          input.collectionReason ||
            (isNy
              ? `Mverani "${col}" pa LOWERVIBE — zosankha zam\'ndandanda weniweni zokhala ndi nyimbo zosiyanasiyana.`
              : `Explore "${col}" on LOWERVIBE — curated from live catalog tracks and ready for uninterrupted listening or offline sync.`),
        ];
      }
      if (input.collectionReason && bodyParagraphs[0] !== input.collectionReason) {
        metaRows.push({ label: isNy ? 'Cholinga cha Mndandanda' : 'Collection Purpose', value: input.collectionReason });
      }
      ctaLabel = ctaLabel || (isNy ? 'Onani Mndandanda' : 'Listen to Collection');
      break;
    }

    case 'support_contact': {
      eyebrow = isNy ? 'THANDIZO LA LOWERVIBE' : 'LOWERVIBE SUPPORT DESK';
      subject = subject || (isNy ? 'Uthenga wanu walandiridwa ku LOWERVIBE Support' : 'Support message received — LOWERVIBE');
      headline = headline || (isNy ? 'Takulandirani, uthenga wanu wafika' : 'We received your message');
      if (bodyParagraphs.length === 0) {
        bodyParagraphs = [
          isNy
            ? `Zikomo ${name} chifukwa chotilembera. Gulu lathu la ku Nsanje Boma likuyang'ana nkhani yanu ndipo tidzakuyankhani posachedwa.`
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
      eyebrow = isNy ? 'CHIDZIWITSO CHA LOWERVIBE' : 'LOWERVIBE UPDATE';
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
  const safeSecondaryUrl = input.secondaryCtaUrl ? sanitizeEmailActionUrl(input.secondaryCtaUrl, origin) : null;
  const safeArtwork = sanitizeOptionalArtworkUrl(input.artworkUrl, origin);

  const applyTokens = (str: string): string => (str ? str.replace(/\{name\}/g, name) : '');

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
    secondaryCtaLabel: applyTokens(input.secondaryCtaLabel || ''),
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
          ? 'LOWERVIBE Media House · Nsanje Boma, TA Ngabu, M1 Road, Malawi. Imelo yaulere yotumizidwa kuchokera ku dongosolo la LOWERVIBE.'
          : 'LOWERVIBE Media House · Nsanje Boma, TA Ngabu, M1 Road, Malawi · Independent Music Platform')
    ),
  };
}

export function renderLowervibeEmail(input: LowervibeEmailTemplateInput): RenderedLowervibeEmail {
  const data = resolveDefaults(input);
  const year = new Date().getFullYear();

  const metaHtml =
    data.metaRows.length > 0
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:20px 0;background:#141815;border:1px solid rgba(255,255,255,0.12);border-radius:14px;overflow:hidden;">
          ${data.metaRows
            .map(
              (row, i) => `<tr>
                <td style="padding:11px 16px;font-size:12px;color:#9CA39E;font-family:monospace;border-top:${i === 0 ? 'none' : '1px solid rgba(255,255,255,0.08)'};width:38%;">${escapeEmailHtml(row.label)}</td>
                <td style="padding:11px 16px;font-size:13px;font-weight:700;color:#F5F7F2;border-top:${i === 0 ? 'none' : '1px solid rgba(255,255,255,0.08)'};word-break:break-word;">${escapeEmailHtml(row.value)}</td>
              </tr>`
            )
            .join('')}
        </table>`
      : '';

  const highlightsHtml =
    data.highlights.length > 0
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;">
          ${data.highlights
            .slice(0, 5)
            .map((item) => {
              const itemUrl = item.url ? sanitizeEmailActionUrl(item.url, data.origin) : null;
              return `<tr>
                <td style="padding:10px 14px;background:#141815;border:1px solid rgba(255,255,255,0.08);border-radius:12px;">
                  <div style="font-size:14px;font-weight:700;color:#FFFFFF;">${escapeEmailHtml(item.title)}</div>
                  ${item.subtitle ? `<div style="font-size:12px;color:#9CA39E;margin-top:2px;">${escapeEmailHtml(item.subtitle)}</div>` : ''}
                  ${itemUrl ? `<div style="margin-top:6px;"><a href="${escapeEmailHtml(itemUrl)}" style="font-size:12px;font-weight:700;color:${data.accentHex};text-decoration:none;">Listen &rarr;</a></div>` : ''}
                </td>
              </tr>
              <tr><td style="height:8px;"></td></tr>`;
            })
            .join('')}
        </table>`
      : '';

  const effectiveCode = input.code || input.otpCode;

  const codeHtml = effectiveCode
    ? `<div style="margin:22px 0;padding:22px 18px;background:#141815;border:1px solid ${data.accentHex};border-radius:16px;text-align:center;">
        <div style="font-size:10px;font-family:monospace;letter-spacing:0.16em;text-transform:uppercase;color:#9CA39E;margin-bottom:8px;">${data.isNy ? 'NAMBALA YACHITETEZO' : 'ONE-TIME SECURITY CODE'}</div>
        <div style="font-family:monospace;font-size:34px;font-weight:800;letter-spacing:0.26em;color:${data.accentHex};">${escapeEmailHtml(effectiveCode)}</div>
      </div>`
    : '';

  const securityHtml = data.securityNote
    ? `<div style="margin:18px 0 0;padding:13px 15px;background:#121512;border:1px solid rgba(255,255,255,0.08);border-left:3px solid ${data.accentHex};border-radius:12px;font-size:12px;line-height:1.55;color:#A7AEA3;">
        ${escapeEmailHtml(data.securityNote)}
      </div>`
    : '';

  const artworkHtml = data.safeArtwork
    ? `<div style="margin:0 0 20px;">
        <img src="${escapeEmailHtml(data.safeArtwork)}" alt="${escapeEmailHtml(data.headline)}" width="100%" style="max-width:480px;max-height:240px;object-fit:cover;border-radius:16px;display:block;border:1px solid rgba(255,255,255,0.1);" />
      </div>`
    : '';

  const html = `<!doctype html>
<html lang="${data.isNy ? 'ny' : 'en'}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeEmailHtml(data.subject)}</title>
</head>
<body style="margin:0;padding:0;background:#080908;color:#F5F7F2;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeEmailHtml(data.preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#080908;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#0E110E;border:1px solid rgba(255,255,255,0.12);border-radius:24px;overflow:hidden;">
          <tr>
            <td style="height:4px;background:${data.accentHex};font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:24px 28px 20px;border-bottom:1px solid rgba(255,255,255,0.08);background:linear-gradient(135deg,#121810 0%,#0E110E 100%);">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td>
                    <span style="display:inline-block;padding:6px 11px;border-radius:10px;background:${data.accentHex};color:${data.accentContrast};font-weight:900;font-size:12px;letter-spacing:0.12em;">LOWERVIBE</span>
                  </td>
                  <td align="right" style="font-size:11px;font-family:monospace;letter-spacing:0.14em;color:${data.accentHex};text-transform:uppercase;">
                    ${escapeEmailHtml(data.eyebrow)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              ${artworkHtml}
              <h1 style="margin:0 0 14px;font-size:24px;line-height:1.25;font-weight:800;color:#FFFFFF;">${escapeEmailHtml(data.headline)}</h1>
              ${data.bodyParagraphs
                .map(
                  (p) =>
                    `<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#C7CCC4;">${escapeEmailHtml(p)}</p>`
                )
                .join('')}
              ${codeHtml}
              ${metaHtml}
              ${highlightsHtml}
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0 8px;">
                <tr>
                  <td style="border-radius:14px;background:${data.accentHex};">
                    <a href="${escapeEmailHtml(data.safeCtaUrl)}" style="display:inline-block;padding:13px 22px;font-size:14px;font-weight:800;color:${data.accentContrast};text-decoration:none;border-radius:14px;">${escapeEmailHtml(data.ctaLabel)}</a>
                  </td>
                  ${
                    data.safeSecondaryUrl && data.secondaryCtaLabel
                      ? `<td style="width:10px;"></td>
                         <td style="border-radius:14px;border:1px solid rgba(255,255,255,0.2);background:#161A16;">
                           <a href="${escapeEmailHtml(data.safeSecondaryUrl)}" style="display:inline-block;padding:13px 18px;font-size:13px;font-weight:700;color:#F5F7F2;text-decoration:none;border-radius:14px;">${escapeEmailHtml(data.secondaryCtaLabel)}</a>
                         </td>`
                      : ''
                  }
                </tr>
              </table>
              <p style="margin:14px 0 0;font-size:11px;color:#7E857C;word-break:break-all;">
                ${data.isNy ? 'Ulalo wachindunji:' : 'Direct link:'} <a href="${escapeEmailHtml(data.safeCtaUrl)}" style="color:${data.accentHex};">${escapeEmailHtml(data.safeCtaUrl)}</a>
              </p>
              ${securityHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background:#0A0C0A;border-top:1px solid rgba(255,255,255,0.08);font-size:11px;line-height:1.6;color:#7E857C;">
              <div>${escapeEmailHtml(data.footerNote)}</div>
              <div style="margin-top:6px;">&copy; ${year} LOWERVIBE Media House &middot; Independent Music Platform</div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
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
    textLines.push('', `Code: ${effectiveCode}`);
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
  textLines.push('', `${data.ctaLabel}: ${data.safeCtaUrl}`, '', data.footerNote);

  return {
    templateId: input.templateId,
    subject: data.subject,
    preheader: data.preheader,
    html,
    text: textLines.join('\n'),
  };
}
