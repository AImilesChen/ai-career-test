export type LegalPage = {
  title: string;
  desc: string;
  sections: Array<[heading: string, paragraphs: string[]]>;
};

export const legalPages: Record<string, LegalPage> = {
  privacy: {
    title: 'Privacy Policy',
    desc: 'This policy explains what information AI Career Test handles, why it is used, where it is processed, and the choices available to you.',
    sections: [
      ['Information we collect', [
        'You can complete the free assessment without a Google account. We process your answers, assessment identifier, score profile, career matches, timestamps, and limited technical or security logs needed to operate the service.',
        'If you choose Google sign-in, Google provides an account identifier, email address, name, and profile image. If you buy a report, we also retain the related Stripe customer, checkout, payment, order, refund, and entitlement identifiers and statuses. We do not receive or store your full card number or CVC.',
      ]],
      ['How we use information', [
        'We use this information to maintain your session, score the assessment, connect an anonymous result to your signed-in account, prevent abuse, process a requested purchase, generate and deliver a report, provide support, enforce refunds, and meet legal or accounting duties.',
        'For paid reports, only the minimum assessment projection needed to explain your career signals is sent to the configured AI report provider. Direct identifiers such as your email address are excluded from that report prompt.',
      ]],
      ['Service providers', [
        'Google provides OAuth sign-in. Cloudflare provides website delivery, serverless processing, D1 database storage, and private R2 report storage. Stripe hosts checkout and processes payment and refund events. Resend delivers transactional report emails. Plausible provides optional privacy-focused analytics only after you consent. Google Analytics 4 provides aggregate traffic measurement and Microsoft Clarity provides interaction analytics; both load only after you explicitly accept Analytics in the consent panel.',
        'Each provider may process data under its own terms and privacy policy. We use these providers only for the functions described above and do not sell personal information.',
      ]],
      ['Retention and security', [
        'Assessment answers and generated report records are scheduled for deletion after 30 days. Secure PDF download links expire after seven days. Session and OAuth credentials expire on shorter operational schedules; expired session rows linked to purchases may be minimized and retained only as necessary to prevent deletion of the related transaction record. Purchase, refund, fraud-prevention, and accounting records may be kept longer where reasonably necessary or legally required.',
        'We use HTTPS, signed HttpOnly session cookies, OAuth state and PKCE protections, private report storage, order-level access checks, and time-limited signed downloads. No internet service can guarantee absolute security.',
      ]],
      ['Your choices and rights', [
        'You may reject non-essential analytics without losing access to the test. Depending on your location, you may ask to access, correct, export, or delete your personal information, object to or restrict certain processing, or withdraw analytics consent.',
        'Send a request from the relevant account email to support@aicareertest.work. We may need to verify the request and may retain limited records when required for security, transactions, disputes, or law.',
      ]],
      ['Age and international processing', [
        'The service is intended for users age 13 and older. If local law requires parental consent at a higher age, use the service only with that consent. Providers may process information in countries other than your own, subject to their safeguards and applicable law.',
      ]],
    ],
  },
  terms: {
    title: 'Terms of Service',
    desc: 'These terms govern use of the free assessment and the optional one-time digital reports.',
    sections: [
      ['Service and eligibility', [
        'AI Career Test is an independent self-exploration tool. You must be at least 13 and legally able to accept these terms. The free assessment can be completed anonymously; Google sign-in is required before purchasing or accessing an account-linked paid report.',
      ]],
      ['Results are not professional advice', [
        'Career matches, scores, skill-gap observations, resume themes, and roadmaps are informational estimates based on your responses. They are not psychological testing, employment screening, legal, medical, financial, or professional career advice, and they do not promise a job, salary, admission, or other outcome.',
      ]],
      ['One-time purchases', [
        'The Full Career Report costs $4.99 and the Resume Direction Pack costs $9.99. Each is a separate one-time digital purchase; there is no subscription or automatic renewal. Customer-facing prices are tax included. A paid entitlement is created only after Stripe confirms payment to the server.',
        'Reports are linked to the assessment, order, plan, and report version purchased. A higher-priced pack is not created by changing a URL or browser value. Paid access may be revoked after a refund, dispute, chargeback, or misuse.',
      ]],
      ['Delivery', [
        'A completed purchase is fulfilled through a secure in-site PDF download and transactional email to the Google account email. Download links expire after seven days and can be refreshed while the entitlement remains active and the report remains within the stated 30-day retention window. Email and PDF delivery are tracked separately; contact support if either channel fails.',
      ]],
      ['Acceptable use', [
        'Do not probe or bypass security, impersonate another person, submit another person’s assessment without permission, interfere with the service, automate abusive traffic, resell reports, or use results as the sole basis for a high-impact employment decision.',
      ]],
      ['Availability and liability', [
        'We may maintain, change, suspend, or discontinue features when reasonably necessary. To the extent permitted by law, the service is provided without guarantees of accuracy, uninterrupted availability, or fitness for a particular decision. Nothing in these terms removes rights that cannot lawfully be excluded.',
      ]],
    ],
  },
  'cookie-policy': {
    title: 'Cookie Policy',
    desc: 'This policy explains essential browser storage and optional measurement on AI Career Test.',
    sections: [
      ['Essential storage', [
        'The __aict_session cookie maintains an anonymous or signed-in session for up to seven days. Short-lived __aict_oauth_state and __aict_csrf cookies protect Google OAuth sign-in. These cookies are Secure and are used only to provide requested authentication and security functions.',
        'Browser local storage may preserve your unfinished assessment draft and the ai-career-test-consent-v1 choice. Essential storage is not used for advertising.',
      ]],
      ['Optional analytics', [
        'Plausible may measure page views and product events only after you select Accept all or enable Analytics in preferences. Google Analytics 4 and Microsoft Clarity also load only after that consent. Rejecting non-essential analytics does not affect the assessment, sign-in, purchase, or report delivery.',
      ]],
      ['Manage your choice', [
        'Use Manage preferences in the consent panel when it is shown. You can reset the choice by clearing the ai-career-test-consent-v1 local-storage item in your browser. You may also block or delete cookies in browser settings, although removing essential cookies signs you out and may interrupt an unfinished test.',
      ]],
    ],
  },
  'refund-policy': {
    title: 'Refund Policy',
    desc: 'This policy covers the Full Career Report and Resume Direction Pack, which are one-time digital products.',
    sections: [
      ['Digital report purchases', [
        'Because a personalized digital report is generated for the purchaser, sales are generally final once the report is generated and made available, except where applicable law requires otherwise.',
      ]],
      ['Generation or delivery problems', [
        'If your paid report is not generated, is materially incomplete because of a service error, or cannot be downloaded, contact support@aicareertest.work within seven days of purchase. Include the account email and Stripe transaction reference, but never send card details, passwords, or security codes.',
        'We will first try to restore or regenerate the purchased report at no extra charge. If we cannot provide the purchased digital product, we may issue a full refund, including the amount displayed as tax included, subject to the payment provider and applicable law.',
      ]],
      ['Review and access after refund', [
        'A request is reviewed against the order and delivery record. Sending a request does not itself confirm a refund. When Stripe confirms a refund or dispute, the associated entitlement is revoked and existing or refreshed report download links stop working.',
      ]],
    ],
  },
  disclaimer: {
    title: 'Disclaimer',
    desc: 'Important limitations of career exploration results and automated interpretation.',
    sections: [
      ['Self-exploration only', ['The assessment, career matches, fit signals, roadmaps, resume themes, and AI-assisted explanations are educational self-exploration materials, not professional career, psychological, legal, financial, medical, or educational advice.']],
      ['No guaranteed outcome', ['No career, salary, employment, promotion, admission, or educational result is promised. Verify role requirements, consider your circumstances, test options through real-world research, and consult a qualified professional before a major decision.']],
      ['Input and model limitations', ['Results depend on your responses, the scoring model, available career data, and automated interpretation. They may be incomplete, outdated, or unsuitable for your situation.']],
    ],
  },
  'ai-policy': {
    title: 'AI Policy',
    desc: 'This policy explains how automated scoring and AI-assisted report writing are used.',
    sections: [
      ['Automated scoring', ['The free result is produced from versioned scoring rules that combine interests, personality, work values, skills, and AI-readiness signals. It suggests directions to explore rather than making an employment decision or psychological diagnosis.']],
      ['Paid report generation', ['After Stripe confirms an eligible purchase, the service may send a minimized assessment projection to the configured AI report provider to draft the purchased report. The prompt excludes the Google account email and other direct account identifiers. Different paid plans use separate prompts, orders, and report versions.']],
      ['Human judgment and corrections', ['AI-assisted text may be inaccurate, repetitive, incomplete, or biased. Do not rely on it as the sole basis for an important decision. If a report is materially incomplete because of a service error, use the support and refund process described on this site.']],
    ],
  },
};
