type ResourceIcon = 'compass' | 'growth' | 'template' | 'checker' | 'resume' | 'letter' | 'prep' | 'practice';
type AnalyticsPlacement = 'desktop_header' | 'career_tools_menu';

export type NavigationItem = {
  label: string;
  href: string;
  match: string;
  start?: string;
  history?: boolean;
  icon?: ResourceIcon;
  analyticsPlacement?: AnalyticsPlacement;
};

type ResourceGroup = {
  label: 'CAREER' | 'RESUME' | 'INTERVIEW';
  name: string;
  symbol: 'ClipboardDocumentCheck' | 'ChatBubbleLeftRight' | 'GlobeAmericas';
  items: NavigationItem[];
};

export const checker: NavigationItem = {
  label: 'ATS Resume Checker',
  href: '/ats-resume-checker',
  match: '/ats-resume-checker',
};
export const primaryNavigation: NavigationItem[] = [
  { label: 'Free Career Test', href: '/test', match: '/test' },
  checker,
];

export const resourceGroups: ResourceGroup[] = [
  {
    label: 'CAREER',
    name: 'Career planning',
    symbol: 'GlobeAmericas',
    items: [
      {
        label: 'Explore Careers',
        href: '/careers',
        match: '/careers',
        icon: 'compass',
        analyticsPlacement: 'desktop_header',
      },
      {
        label: 'Career Coach',
        href: '/workspace?tab=coach&open=1',
        match: '/coach',
        icon: 'growth',
      },
      {
        label: 'Job Matches',
        href: '/workspace?tab=jobs&open=1',
        match: '/job-feed',
        icon: 'compass',
      },
      {
        label: 'Career Growth',
        href: '/growth',
        match: '/growth',
        icon: 'growth',
        analyticsPlacement: 'career_tools_menu',
      },
    ],
  },
  {
    label: 'RESUME',
    name: 'Resume & cover letter',
    symbol: 'ClipboardDocumentCheck',
    items: [
      {
        label: 'My scans',
        history: true,
        href: '/workspace?tab=resume',
        match: '/workspace?tab=resume',
        icon: 'checker',
      },
      {
        label: 'Resume Templates',
        href: '/resume-templates',
        match: '/resume-templates',
        icon: 'template',
        analyticsPlacement: 'career_tools_menu',
      },
      {
        label: 'Resume Builder',
        href: '/workspace/resumes/new',
        match: '/workspace/resumes',
        icon: 'resume',
        analyticsPlacement: 'career_tools_menu',
      },
      {
        label: 'Cover Letter Builder',
        href: '/workspace/cover-letters/new',
        match: '/workspace/cover-letters',
        icon: 'letter',
        analyticsPlacement: 'career_tools_menu',
      },
    ],
  },
  {
    label: 'INTERVIEW',
    name: 'Interview & offers',
    symbol: 'ChatBubbleLeftRight',
    items: [
      {
        label: 'Interview Prep',
        href: '/interview-prep',
        match: '/interview-prep',
        icon: 'prep',
        analyticsPlacement: 'desktop_header',
      },
      {
        label: 'Mock Interview',
        href: '/workspace/mock-interviews',
        start: '/workspace/mock-interviews/new',
        match: '/workspace/mock-interviews',
        icon: 'practice',
      },
      {
        label: 'Salary Negotiation',
        href: '/workspace/negotiations',
        start: '/workspace/negotiations/new',
        match: '/workspace/negotiations',
        icon: 'prep',
      },
      {
        label: 'Interview Practice',
        href: '/workspace/interview-practice',
        start: '/workspace/interview-practice/new',
        match: '/workspace/interview-practice',
        icon: 'practice',
        analyticsPlacement: 'career_tools_menu',
      },
    ],
  },
];
