export const siteUrl = 'https://aicareertest.work';

export const faq = [
  {
    q: 'Is this a personality test?',
    a: 'It includes personality elements, but also considers interests, values, skills, and AI readiness. The goal is to suggest directions, not label you.',
  },
  {
    q: 'Is the career test accurate?',
    a: 'It uses established career psychology frameworks and structured interpretation. It is a self-exploration tool, not a professional assessment. Use results as a starting point.',
  },
  {
    q: 'How much does the full report cost?',
    a: 'The Full Career Report is a one-time purchase of $4.99 tax included. The Resume Direction Pack is a separate one-time purchase of $9.99 tax included.',
  },
  {
    q: 'What do I get for free?',
    a: 'You can answer all 40 questions and see your strongest signals, score profile, and top career directions. Optional paid reports add deeper explanations and action planning.',
  },
];

type SeoPage = {
  title: string;
  description: string;
  h1: string;
  headline: string;
  sub: string;
  whoFor: string;
  whatYouLearn: string;
  howToUse: string;
};

export const seoPages: Record<string, SeoPage> = {
  '/career-test': {
    title: 'Career Test with AI Insights — Explore Your Next Step',
    description: 'Take a free 40-question career test combining interests, personality, values, skills, and AI readiness to explore practical career directions.',
    h1: 'Career Test with AI Insights',
    headline: 'Explore careers that fit your personality and skills',
    sub: 'This free career test blends RIASEC interests, Big Five work-style signals, values, skills, and AI readiness into one structured reflection.',
    whoFor: 'Use it when you have several possible directions, feel stuck between interests and practical constraints, or want a clearer starting point before researching roles. It is designed for exploration—not to force you into a single label.',
    whatYouLearn: 'Your free result highlights your strongest signal area, compares four dimensions, and suggests career directions worth investigating. Each match is a hypothesis based on your answers, not a prediction or hiring decision.',
    howToUse: 'Choose one suggested direction, read several current job descriptions, talk with someone doing the work, and try a small project. Compare what feels energizing with the skills, training, pay, and working conditions the role actually requires.',
  },
  '/ai-career-change-test': {
    title: 'AI Career Change Test — Find a Direction That Fits',
    description: 'Considering a career change? Compare interests, work style, values, transferable skills, and AI readiness before choosing your next direction.',
    h1: 'AI Career Change Test',
    headline: 'Thinking about changing careers?',
    sub: 'Get a structured look at where your interests, personality, transferable skills, and AI-era strengths might fit next.',
    whoFor: 'This path is for people who know their current role is no longer right but do not yet know what should replace it. It helps separate temporary job frustration from deeper mismatches in work environment, values, tasks, or growth direction.',
    whatYouLearn: 'The result surfaces possible career directions and the signals behind them. It also gives you language for transferable strengths so you can compare options without assuming that a career change means starting from zero.',
    howToUse: 'Shortlist two directions and run low-risk experiments: interview a practitioner, complete a realistic sample task, and identify one skill gap. Use evidence from those experiments before investing in a degree, bootcamp, or resignation.',
  },
  '/career-personality-test': {
    title: 'Career Personality Test — Match Your Traits to Careers',
    description: 'Explore how Big Five work-style traits, RIASEC interests, values, and skills may connect to suitable career environments and role directions.',
    h1: 'Career Personality Test',
    headline: 'Which careers match your personality?',
    sub: 'See how your work style and interests connect to role environments—without treating personality as a permanent box.',
    whoFor: 'Use this page if you are asking whether you prefer independent or collaborative work, structure or variety, deep focus or frequent interaction. Those preferences can influence fit, but they do not determine what you are capable of learning.',
    whatYouLearn: 'The test combines personality-related work-style signals with interests, values, and skills. That broader view avoids the common mistake of recommending a role from personality alone while ignoring motivation and practical strengths.',
    howToUse: 'Compare the suggested work environments with real teams and job descriptions. A role title can feel very different across organizations, so evaluate daily tasks, manager expectations, pace, autonomy, and stakeholder contact—not just the title.',
  },
  '/personality-career-test': {
    title: 'Personality Career Test — From Traits to Career Paths',
    description: 'Turn personality and work-style signals into career ideas, then validate them through role research and practical next steps.',
    h1: 'Personality Career Test',
    headline: 'From personality traits to career paths',
    sub: 'Discover how your natural work style can inform career exploration when considered alongside interests, values, and skills.',
    whoFor: 'This test is useful when generic lists such as “best jobs for introverts” feel too shallow. It looks beyond a single trait and asks how several dimensions combine in the way you prefer to solve problems and contribute.',
    whatYouLearn: 'You receive a balanced signal profile and several career directions to explore. The result explains relative strengths rather than declaring a fixed personality type, making it easier to consider adjacent roles and environments.',
    howToUse: 'Treat each match as a research question. Ask which parts of the role fit your preferred style, which parts would require adaptation, and whether the organization offers the conditions you need to perform well.',
  },
  '/career-test-for-adults': {
    title: 'Career Test for Adults — Explore Your Next Move',
    description: 'A free career test for adults weighing a new direction, built around interests, values, work style, skills, and practical next steps.',
    h1: 'Career Test for Adults',
    headline: 'Career clarity for adults',
    sub: 'Use your experience as evidence while exploring what could fit next—not as a reason to stay stuck.',
    whoFor: 'It is designed for adults returning to work, recovering from burnout, adapting to industry change, or reconsidering priorities. Your existing experience, constraints, responsibilities, and network all matter when evaluating a move.',
    whatYouLearn: 'The result organizes your current signals into career directions and highlights areas that may transfer across industries. It does not assume that the right next step must be a dramatic reinvention; an adjacent role may be the stronger option.',
    howToUse: 'Compare each direction on four practical factors: transferable skills, learning time, income transition, and access to opportunities. Then test the leading option with a conversation, course module, volunteer task, freelance project, or internal assignment.',
  },
  '/career-test-after-30': {
    title: 'Career Test After 30 — Plan Your Next Move',
    description: 'Explore career directions after 30 using your experience, values, work style, transferable skills, and AI-era opportunities.',
    h1: 'Career Test After 30',
    headline: 'Changing careers after 30?',
    sub: 'Explore where your experience, values, and skills could take you next without assuming you must start over.',
    whoFor: 'This path is for people balancing career change with income, family, location, or time constraints. It recognizes that a realistic transition uses accumulated strengths and relationships rather than discarding them.',
    whatYouLearn: 'Your result identifies career directions connected to your current profile and helps you name transferable capabilities. It can reveal whether you need a new profession, a new industry, a different work environment, or simply a better-shaped version of your current role.',
    howToUse: 'Build a transition plan around evidence. Identify one adjacent move, one stretch move, and one low-risk experiment. Check required credentials and salary ranges directly, then choose the path with the best balance of fit, feasibility, and learning value.',
  },
  '/career-aptitude-test': {
    title: 'Career Aptitude Test — Skills, Interests & Career Fit',
    description: 'Explore career fit through skills, interests, values, work style, and AI readiness with a free 40-question aptitude-style assessment.',
    h1: 'Career Aptitude Test',
    headline: 'What careers fit your skills and interests?',
    sub: 'Combine what you enjoy, how you work, what matters to you, and what you can build into a clearer list of directions.',
    whoFor: 'Use this assessment when skill lists alone produce too many options or when your strongest current skill does not reflect the work you want. Aptitude is treated as a mix of present strengths, interests, and learning potential—not an unchangeable limit.',
    whatYouLearn: 'The result compares four signal areas and suggests roles where the combination may be useful. It also helps distinguish a capability you possess from a task you actually want to perform regularly.',
    howToUse: 'Validate each suggestion against real requirements. Note which skills transfer immediately, which can be demonstrated through a portfolio, and which require formal training. Favor small proof-of-skill projects before expensive commitments.',
  },
  '/what-career-is-right-for-me': {
    title: 'What Career Is Right for Me? — Free AI Career Test',
    description: 'Answer 40 questions to explore career directions based on your interests, personality, values, skills, and AI readiness.',
    h1: 'What Career Is Right for Me?',
    headline: 'Turn a broad question into practical options',
    sub: 'Answer 40 questions about your interests, work style, values, and skills to explore career directions built around your profile.',
    whoFor: 'This is a starting point for students, adults, and career changers who feel overwhelmed by too many titles. Instead of searching for one perfect career, it narrows the question to a few directions you can investigate with real evidence.',
    whatYouLearn: 'You see your strongest signal area, a comparison across four dimensions, and several career matches. The matches show where your answers point today; they are not permanent labels and may change as your skills and priorities develop.',
    howToUse: 'Pick the top two directions and compare daily work, entry routes, compensation, location, and growth. Talk to practitioners and complete a representative task. The right next move is the option that survives contact with reality—not simply the highest score.',
  },
};
