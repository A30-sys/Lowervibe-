// Client-side bridge & zero-cost email composer helpers using the unified LOWERVIBE email template API
export type {
  AuthEmailCustomization,
  AuthEmailTemplateId,
  AuthEmailTemplatesConfig,
  EmailHighlightItem,
  EmailMetaRow,
  LowervibeEmailTemplateId,
  LowervibeEmailTemplateInput,
  RenderedLowervibeEmail,
} from '../../server/emailTemplates';
export {
  DEFAULT_AUTH_EMAIL_CUSTOMIZATIONS,
  renderLowervibeEmail,
  sanitizeAuthEmailTemplatesConfig,
  sanitizeEmailActionUrl,
  sanitizeHexColor,
} from '../../server/emailTemplates';
