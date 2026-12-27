import { skillSignals } from './ats-evidence';
import { sectionName } from '../resume-headings';
import { hasMeasuredOutcome } from '../resume-writing';
import type { ReviewNote, ReviewExcerpts } from '../resume-api';

// Built only for an authorized result view. Never persist quotes in diagnostic_json or analytics.
const bullet = /^(?:[-•*]|\d+[.)])\s+/;
const contact =
  /@|https?:|www\.|linkedin\.|github\.|\d[\d ().-]{7,}\d|\b(?:phone|email|address|mobile|contact|references?|social security|date of birth)\s*[:=]|\b\d{1,6}\s+.{1,36}\s(?:street|avenue|road|drive|boulevard)\b/i;
const excluded =
  /\b(?:never|not|no|without|haven't|didn't|don't|learning|studying|aspiring|hoping|seeking|training only|plan to|would like to|want to|team|they|colleagues?|someone else)\b/i;
const pending =
  /\b(?:goal|goals|target|targets|aimed|planned|targeted|expected|estimated|forecasted savings|projected|potential|could|would|hypothetical)\b/i;
const safe = (s: string) => s.length > 0 && s.length <= 360 && !contact.test(s) && !/[<>\[\]{}]/.test(s);
const normal = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.!?;]+$/, '')
    .trim();
type Advice = Pick<ReviewNote, 'kind' | 'headline' | 'reason' | 'rewrite' | 'question'>;
const ask = (headline: string, reason: string, question: string): Advice => ({
  kind: 'clarify',
  headline,
  reason,
  question,
});
const edit = (headline: string, reason: string, rewrite: string): Advice => ({
  kind: 'edit',
  headline,
  reason,
  rewrite,
});
const keep = (headline: string, reason: string): Advice => ({ kind: 'keep', headline, reason });

// Only local syntactic transformations. Never join two bullets or add a fact.
const tools =
  '(?:Excel|Microsoft Excel|Power BI|Tableau|SQL|Python|R|JavaScript|QuickBooks|Salesforce|AutoCAD|Revit|Redis|Kubernetes|Google Sheets|Google Analytics|PostgreSQL|SAP|Microsoft Project|Mailchimp|Outlook)';
function concise(body: string): Advice | undefined {
  if (
    body.length > 160 ||
    /[;!?]|\.\s|\b(?:if|may|might|partially|helped|supported|assisted|proposed|approximately|up to)\b/i.test(
      body,
    )
  )
    return;
  const s = body.replace(/\.$/, '');
  const pair = s.match(
    /^(Documented|Prepared|Reviewed|Coordinated|Maintained|Designed|Created|Built) ([^,;]+?) and (trained|administered|coached|supervised|mentored|scheduled|onboarded) ([^,;]+)$/,
  );
  if (pair && !/\b(?:to|by|after|while|before|that|who|which|and)\b/i.test(pair[2]) && !/\d/.test(s))
    return edit(
      'Separate two responsibilities',
      'The second action is easy to miss at the end. Use two short sentences so each contribution stands on its own.',
      pair[1] + ' ' + pair[2] + '. ' + pair[3][0].toUpperCase() + pair[3].slice(1) + ' ' + pair[4] + '.',
    );
  const evaluated = s.match(
    /^Used (Google Analytics and Google Ads|Google Ads and Google Analytics|Excel and SQL|SQL and Excel) to (evaluate|analyze|compare|monitor) ([A-Za-z ]+)$/,
  );
  if (evaluated && !/\b(?:and|or|to|for|using|with)\b/i.test(evaluated[3])) {
    const verb: Record<string, string> = {
      evaluate: 'Evaluated',
      analyze: 'Analyzed',
      compare: 'Compared',
      monitor: 'Monitored',
    };
    return edit(
      'Lead with the analysis',
      'Keep both tools, but let the first words describe your work.',
      verb[evaluated[2]] + ' ' + evaluated[3] + ' using ' + evaluated[1] + '.',
    );
  }
  // The task and its object must already be explicit in the source.
  let m = s.match(new RegExp('^Created (' + tools + ') forecasts for ([a-z][a-z -]{2,55})$', 'i'));
  if (m && !/\b(?:for|with|by|to|using|during|from|on|over|across|and|via|in)\b/i.test(m[2]))
    return edit(
      'Lead with the forecast',
      'The shorter version puts what you forecast first and keeps the tool.',
      'Forecasted ' + m[2] + ' in ' + m[1] + '.',
    );
  m = s.match(
    new RegExp(
      '^(Built|Created|Designed|Prepared|Maintained|Developed|Produced) (' +
        tools +
        ') (dashboards?|reports?|models?|templates?|presentations?|spreadsheets?|workbooks?|visualizations?|drawings?|charts?)( for .{1,85})?$',
      'i',
    ),
  );
  if (m && m[4] && /\bdashboards?\b/i.test(m[3]))
    return keep(
      'Keep the dashboard example',
      'The tool, deliverable and intended use are already clear. Keep all three together.',
    );
  if (m && !m[4]?.includes(',') && !/\b(?:and|using|with|via|in|by)\b/i.test(m[4] || ''))
    return edit(
      'Put the deliverable first',
      'Keep the tool next to the work you produced' + (m[4] ? ' and retain its purpose.' : '.'),
      m[1] + ' ' + m[3] + ' in ' + m[2] + (m[4] || '') + '.',
    );
  m = s.match(
    new RegExp(
      '^Used (' +
        tools +
        ') to (create|build|analyze|clean|prepare|manage|track|design|review|automate|validate|maintain|process|develop|update|write|forecast|visualize|test|monitor|reconcile|compile|deliver|produce) (.{3,116})$',
      'i',
    ),
  );
  if (m && !/\b(?:and|or|but|with|using|to|by|through|via|on behalf)\b|[,():]/i.test(m[3])) {
    const past: Record<string, string> = {
      create: 'Created',
      build: 'Built',
      analyze: 'Analyzed',
      clean: 'Cleaned',
      prepare: 'Prepared',
      manage: 'Managed',
      track: 'Tracked',
      design: 'Designed',
      review: 'Reviewed',
      automate: 'Automated',
      validate: 'Validated',
      maintain: 'Maintained',
      process: 'Processed',
      develop: 'Developed',
      update: 'Updated',
      write: 'Wrote',
      forecast: 'Forecast',
      visualize: 'Visualized',
      test: 'Tested',
      monitor: 'Monitored',
      reconcile: 'Reconciled',
      compile: 'Compiled',
      deliver: 'Delivered',
      produce: 'Produced',
    };
    return edit(
      'Lead with what you did',
      'Move the action ahead of the tool without changing the task.',
      past[m[2].toLowerCase()] + ' ' + m[3] + ' using ' + m[1] + '.',
    );
  }
  m = s.match(
    /^(?:I )?(built|created|updated|prepared|designed|wrote|maintained|managed|delivered|reviewed|developed|coordinated|documented|analyzed|processed|resolved|trained) (.+?) in order to ([a-z].+)$/i,
  );
  if (m)
    return edit(
      'Keep the purpose, cut two words',
      '“To” expresses the same purpose as “in order to”.',
      s.replace(' in order to ', ' to ') + '.',
    );
  if (
    /^I (?:built|wrote|created|updated|maintained|reviewed|designed|prepared|coordinated|managed|documented|developed|delivered|processed|resolved|trained|analyzed)\b/.test(
      s,
    )
  )
    return edit(
      'Start with the action',
      'The first-person subject is already clear from the role.',
      s[2].toUpperCase() + s.slice(3) + '.',
    );
}
function explain(s: string, marked: boolean): Advice | undefined {
  if (excluded.test(s) || s.split(/\s+/).length < 3) return;
  if (pending.test(s)) {
    if (/\d/.test(s))
      return ask(
        'Separate a target from a result',
        'This figure may describe an expectation. Keep its qualifier unless you can verify the outcome.',
        'What had you completed when the target was set?',
      );
    return;
  }
  if (
    /^(?:I (?:was )?)?(?:responsible for|duties included|helped (?:with|to)|worked on|assisted with|tasked with)\b/i.test(
      s,
    )
  )
    return ask(
      'Clarify your part',
      'This describes a responsibility. Name one step you personally completed, keeping any shared ownership clear.',
      'Which part of this task did you handle yourself?',
    );
  if (s.split(/\s+/).length >= 36)
    return ask(
      'Separate the main contribution',
      'This line has ' +
        s.split(/\s+/).length +
        ' words. Put the main action and result together and move unrelated work to a second bullet.',
      'Which point would you want a recruiter to remember?',
    );
  if (/^(?:delivered|produced|shipped)\s+\d+(?:\.\d+)?%\s+more\s+/i.test(s))
    return keep(
      'Keep the output comparison',
      'The percentage shows how much more was delivered. Keep “more” so it is clear you are describing a change in output, not a share of the total.',
    );
  if (hasMeasuredOutcome(s) && !/[.!?]\s+[A-Z]/.test(s)) {
    const figure = s.match(
      /\b\d+(?:\.\d+)?(?:%|x\b|\s+(?:hours?|days?|minutes?|weeks?|seconds?|users?|clients?|customers?|orders?|points?)\b)|[$€£]\s?[\d,.]+/i,
    )?.[0];
    const tool = s.match(new RegExp('(?:using|with|via|in) (' + tools + ')[.]?$', 'i'))?.[1];
    return keep(
      'Keep this measurable result',
      tool && figure
        ? 'Keep ' +
            tool +
            ' and ' +
            figure +
            ' together. For roles that use ' +
            tool +
            ', move this example near the top of this role.'
        : 'The action and ' +
            (figure ? 'the figure ' + figure : 'its scale') +
            ' are easy to find. Keep the unit and any limits on your claim.',
    );
  }
  const shorter = concise(s);
  if (shorter) return shorter;
  if (
    /\b(?:so that|to support|to help|enabled|resulting in|led to|informed|to monitor|to identify)\b/i.test(s)
  )
    return keep(
      'Keep the purpose',
      'The reader can see how the work was used. Preserve that link when shortening this line.',
    );
  const audience = s.match(
    /^(?:shared|presented|reported|communicated|briefed)\b.+?\b(?:with|to)\s+([a-z][a-z -]{1,42})[.]?$/i,
  )?.[1];
  if (audience && /\b(?:findings|updates|results|reports?|insights|information|progress)\b/i.test(s)) {
    const frequency = s.match(/\b(daily|weekly|monthly|quarterly|annual)\b/i)?.[0];
    if (/\b(?:sales|margin|inventory|revenue|cost|churn|patient|safety|demand|traffic|budget)\b/i.test(s))
      return ask(
        'Connect the update to its use',
        'You named the topic and audience. If you know how the information was used, add that detail.',
        'What did ' + audience + ' use the update for?',
      );
    return ask(
      'Name the topic of the update',
      frequency
        ? 'The audience and timing are clear. The subject is still missing.'
        : 'The audience is clear. A specific finding would make this easier to understand.',
      'What did you tell ' +
        audience +
        ' about' +
        (frequency ? ' in the ' + frequency.toLowerCase() + ' update' : '') +
        '?',
    );
  }
  if (/\bfinancial (?:statements?|reports?)\b/i.test(s))
    return ask(
      'Name the financial check',
      'The tools are clear. Naming the accounts, period or figures checked would show what the report covered.',
      'Which figures did you prepare or verify?',
    );
  if (/\b(?:reports?|reporting)\b/i.test(s) && /\b(?:SQL|Excel|Tableau|Power BI)\b/i.test(s))
    return ask(
      'Name a metric in the report',
      'One measure gives the report a clearer purpose than a longer list of tools.',
      'Which metric did a reader use the report to follow?',
    );
  if (/\b(?:cloud|aws|azure|infrastructure|terraform)\b/i.test(s))
    return ask(
      'Describe one infrastructure change',
      'A hiring manager can see the platform. One change would show what you personally managed.',
      'Which resource did you configure, deploy or maintain?',
    );
  if (/\b(?:interfaces?|front.end)\b/i.test(s))
    return ask(
      'Name the interaction',
      'The frameworks are visible. A specific interaction shows what the interface did.',
      'What could a user do through this interface?',
    );
  if (/\b(?:campaign assets|brand layouts|creative assets)\b/i.test(s))
    return ask(
      'Specify the design output',
      'Describe a format or channel so the reader can picture the work.',
      'What kind of asset did you create for the campaign?',
    );
  if (/\b(?:site plans?|construction drawings?|floor plans?)\b/i.test(s))
    return ask(
      'Give the drawing a purpose',
      'Keep the software names. Add the project stage or constraint the drawing addressed if known.',
      'What did the plan need to communicate?',
    );
  if (/\b(?:meeting materials|meeting notes|agendas?)\b/i.test(s))
    return ask(
      'Clarify the meeting support',
      'Explain what people needed from the materials, without revealing private discussions.',
      'What did attendees need to review or decide?',
    );
  if (/\b(?:dashboards?|visualizations?)\b/i.test(s))
    return ask(
      'Identify one measure',
      'A dashboard is a deliverable. One real measure tells the reader what it showed.',
      'Which metric could someone check on it?',
    );
  if (/\bforecast(?:s|ing|ed)?\b/i.test(s))
    return ask(
      'Explain the forecast',
      'Name the input or the planning use if you can verify it.',
      'What data did you base the forecast on?',
    );
  if (/\b(?:customer|patient|support tickets?|inquiries|complaints?|disputes?|requests?)\b/i.test(s))
    return ask(
      'Give one service example',
      'Use a typical case without including anyone’s private details.',
      'What step did you take to handle that request?',
    );
  if (/\b(?:automated|reduced|increased|improved|grew|saved|lowered|shortened|accelerated|cut)\b/i.test(s))
    return ask(
      'Describe the change',
      'A before-and-after comparison can show the difference even without a number.',
      'What could someone do differently after your work?',
    );
  if (
    /\b(?:prepared|created|built|designed|delivered|maintained|developed|produced|implemented|wrote|managed|analyzed|coordinated|organized|trained|processed|reviewed|handled|deployed|documented|supported|cleaned|resolved|led|scheduled|served|repaired|used|tested|administered|validated|configured|assisted)\b/i.test(
      s,
    )
  ) {
    if (/\bfor\s+[a-z]|\bto (?:track|improve|evaluate|guide|review|reduce|prevent|ensure)\b/i.test(s))
      return keep(
        'Keep the context',
        'The task is linked to an audience or use. Preserve that detail alongside the action.',
      );
    if (/\b(?:infrastructure|services|systems?|interfaces?|deployments?|software|code)\b/i.test(s))
      return ask(
        'Explain what the system handled',
        'The technical work is visible. One concrete workflow would clarify its scope.',
        'Which user task or operation depended on it?',
      );
    if (/\b(?:assets|layouts?|designs?|campaigns?|plans?)\b/i.test(s))
      return ask(
        'Place the work in context',
        'The output is named. Its intended use would help a reader judge its scope.',
        'Where was the work used or presented?',
      );
    return ask(
      'Explain how the work was used',
      'One concrete use will give the action context. No estimate is needed.',
      'Who used this work, and for what purpose?',
    );
  }
  if (marked && s.split(/\s+/).length < 16 && !/\d{4}|[|]/.test(s))
    return ask(
      'Check the scope',
      'Read this as a standalone statement. Keep the part you personally delivered clear.',
      'What was your specific contribution?',
    );
}

export function buildReview(
  raw: string,
  job = '',
  matches: { id: string; term: string; spans: string[] }[] = [],
): ReviewExcerpts {
  const lines = raw
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  const notes: ReviewNote[] = [];
  const counts = { experience: 0, projects: 0 };
  const seen = new Map<string, { span: number; location: string }>();
  const repeated = new Set<string>();
  const sections = new Map<number, string>();
  let section: string | undefined;
  for (const [i, line] of lines.entries()) {
    const head = sectionName(line);
    if (head) section = head;
    if (section) sections.set(i + 1, section);
    if (head || !(section === 'experience' || section === 'projects')) continue;
    const marked = bullet.test(line);
    const n = marked ? ++counts[section] : 0;
    if (!safe(line) || notes.length >= 100) continue;
    const quote = line.replace(bullet, '').trim();
    if (!quote || (/^(?:[A-Z][a-z]+ ){1,3}[A-Z][a-z]+$/.test(quote) && !marked)) continue;
    const location =
      (section === 'experience' ? 'Experience' : 'Projects') +
      ' · ' +
      (marked ? 'Bullet ' + n : 'Line ' + (i + 1));
    const key = normal(quote);
    const prior = seen.get(key);
    if (prior) {
      if (!repeated.has(key)) {
        notes.push({
          kind: 'duplicate',
          span: i + 1,
          location,
          quote,
          headline: 'Check this repeated line',
          reason:
            'It also appears at ' +
            prior.location +
            '. Keep one copy if it describes the same work. For separate roles, distinguish the responsibilities.',
        });
        repeated.add(key);
      }
      continue;
    }
    const note = explain(quote, marked);
    if (!note) continue;
    seen.set(key, { span: i + 1, location });
    notes.push({ ...note, span: i + 1, location, quote });
  }
  const priorities = { duplicate: 0, edit: 1, clarify: 2, keep: 3 };
  if (!job) {
    const skills = skillSignals(raw);
    // Only name a gap when the tool appears literally in a short, private skills list.
    for (const [span, section] of sections) {
      if (section !== 'skills') continue;
      const quote = lines[span - 1].replace(bullet, '');
      if (!safe(quote) || quote.length > 180 || excluded.test(quote) || pending.test(quote)) continue;
      const listed = quote
        .replace(/^[^:]*:\s*/, '')
        .split(/[,;|·]/)
        .map((t) => t.trim())
        .filter(Boolean);
      const candidate = listed.find((t) => skills.listedOnly.includes(t.toLowerCase()));
      if (!candidate) continue;
      const backed = listed.filter((t) => skills.appliedSkills.includes(t.toLowerCase())).slice(0, 3);
      const lead = backed.length
        ? 'You show how you used ' + new Intl.ListFormat('en').format(backed) + '. '
        : '';
      notes.push({
        span,
        location: 'Skills',
        quote,
        ...ask(
          'Back up ' + candidate + ' with an example',
          lead + 'We couldn’t find a clear example for ' + candidate + '.',
          'If you used ' + candidate + ', what task did it help you complete?',
        ),
      });
      break;
    }
  }
  const ordered = notes
    .filter((n) => n.kind === 'duplicate' || !repeated.has(normal(n.quote)))
    .sort((a, b) => priorities[a.kind] - priorities[b.kind] || a.span - b.span);
  const chosen = new Map<string, ReviewNote>();
  for (const note of ordered) if (!chosen.has(note.headline)) chosen.set(note.headline, note);
  const distinct = [...chosen.values()];
  const edits = distinct.filter((x) => x.kind !== 'keep');
  const skill = edits.find((x) => x.location === 'Skills');
  const firstEdit = edits[0],
    firstQuestion = skill || edits.find((x) => x.kind === 'clarify');
  const strong = distinct.filter((x) => x.kind === 'keep');
  const best = strong.find((x) => x.headline === 'Keep this measurable result') || strong[0];
  const main = [
    ...new Set([firstEdit, firstQuestion, best, ...edits, ...strong].filter((x): x is ReviewNote => !!x)),
  ].slice(0, 8);
  const evidence: ReviewExcerpts['evidence'] = [];
  const jobLines = job
    .split(/\r?\n/)
    .map((s) => s.trim().replace(bullet, ''))
    .filter((s) => safe(s));
  for (const match of matches.slice(0, 32)) {
    if (!match.term || match.term.length > 70 || !safe(match.term)) continue;
    const literal = match.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp('(?:^|[^a-z0-9+#])' + literal + '(?=$|[^a-z0-9+#])', 'i');
    const need = jobLines.find((s) => regex.test(s));
    let quote: string | undefined;
    for (const id of match.spans) {
      if (!/^span-\d+$/.test(id)) continue;
      const pos = Number(id.slice(5));
      const line = lines[pos - 1];
      if (
        !line ||
        !safe(line) ||
        !['skills', 'projects', 'experience', 'certifications', 'education'].includes(
          sections.get(pos) || '',
        ) ||
        !regex.test(line)
      )
        continue;
      quote = line.replace(bullet, '');
      break;
    }
    if (need || quote) evidence.push({ id: match.id, need, quote });
  }
  return { notes: main, evidence };
}
