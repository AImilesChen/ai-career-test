import type { Metadata } from 'next';
import Link from 'next/link';
import { publicPageMetadata } from '@/lib/seo-metadata';

export const metadata: Metadata = publicPageMetadata({
  title: 'Support',
  description: 'How to contact AI Career Test support safely and find answers about access, delivery, privacy, AI use, and refunds.',
  path: '/support',
  image: 'brand',
  withBrand: true,
});
export default function SupportPage(){return <main id="main" className="section"><div className="shell prose panel"><p className="eyebrow">Help with your private workspace</p><h1>Support</h1><p>Email <a href="mailto:support@aicareertest.work">support@aicareertest.work</a>. Do not include passwords, payment card details, assessment answers, resume text, or other sensitive information.</p><h2>What we can help with</h2><ul><li><strong>Report delivery:</strong> include the order or assessment reference shown in your workspace.</li><li><strong>Refund review:</strong> describe the purchase and issue; eligibility follows the Refund Policy and applicable law.</li><li><strong>Privacy or deletion:</strong> request deletion of eligible assessment, report, Coach, or resume data.</li><li><strong>Access issues:</strong> describe the page and visible error state without sharing secret links or tokens.</li></ul><p>For refund terms, see the <Link href="/refund-policy">Refund Policy</Link>. For data handling, see <Link href="/privacy">Privacy</Link>.</p></div></main>}
