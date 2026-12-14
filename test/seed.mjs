// Small, realistic sample data for running the CRM screens in tests.
const d = (days) => { const t = new Date(Date.now() + days * 864e5); return t.toISOString().slice(0, 10); };
const ts = (days, hh = '10:00') => d(days) + 'T' + hh;
const U = i => '00000000-0000-4000-8000-' + String(i).padStart(12, '0');
const at = (days = 0) => new Date(Date.now() + days * 864e5).toISOString();
export function seed() {
  const companies = [
    {id: U(1), name: 'Saffron Foods', industry: 'Food & Beverage', city: 'Pune', country: 'India', size: '11-50', gstin: '27AAACS1234F1Z5', state: 'Maharashtra', created_at: at(-40)},
    {id: U(2), name: 'Lotus Skin Co', industry: 'Beauty', city: 'Bengaluru', country: 'India', size: '1-10', created_at: at(-20)},
  ];
  const contacts = [
    {id: U(11), name: 'Asha Rao', company_id: U(1), designation: 'Founder', email: 'asha@saffron.test', phone: '+919800000001', created_at: at(-40)},
    {id: U(12), name: 'Vik Mehta', company_id: U(2), designation: 'Ops lead', email: 'vik@lotus.test', phone: '+919800000002', created_at: at(-20)},
  ];
  const leads = [
    {id: U(21), title: 'Website and CRM for Saffron', company_id: U(1), contact_id: U(11), funnel: 'food-beverage', stage: 'Quote Sent', owner: 'Nandini', amount: 180000, currency: 'INR', source: 'Referral', requirement: 'Ordering site plus CRM', created_at: at(-30)},
    {id: U(22), title: 'Packaging redesign', company_id: U(2), contact_id: U(12), funnel: 'beauty-personal-care', stage: 'New', owner: null, amount: 60000, currency: 'INR', source: 'Instagram', created_at: at(-2)},
    {id: U(23), title: 'Old enquiry', funnel: 'triage', stage: 'Lost', owner: 'Nandini', source: 'Website', created_at: at(-90)},
    {id: U(24), title: 'Won retainer', company_id: U(1), funnel: 'food-beverage', stage: 'Won', owner: 'Nandini', amount: 300000, currency: 'INR', source: 'Referral', created_at: at(-60)},
  ];
  const tasks = [
    {id: U(31), title: 'Send revised quote', lead_id: U(21), due_on: d(-1), done: false, priority: 'High', owner: 'Nandini', created_at: at(-3)},
    {id: U(32), title: 'Call Vik', lead_id: U(22), due_on: d(0), done: false, priority: 'Medium', created_at: at(-1)},
    {id: U(33), title: 'Kickoff deck', due_on: d(3), done: false, priority: 'Low', created_at: at(-1)},
    {id: U(34), title: 'Archive old files', due_on: d(-10), done: true, created_at: at(-12)},
  ];
  const opportunities = [
    {id: U(41), title: 'Saffron CRM build', lead_id: U(21), stage: 'Proposal', amount: 180000, currency: 'INR', close_on: d(20), created_at: at(-10)},
    {id: U(42), title: 'Saffron retainer', lead_id: U(24), stage: 'Won', amount: 300000, currency: 'INR', close_on: d(-30), created_at: at(-50)},
  ];
  const bills = [
    {id: U(51), title: 'MG-Q-001', kind: 'Quotation', company_id: U(1), issued: d(-12), body: 'CRM build', quantity: 1, rate: 180000, created_at: at(-12),
      line_items: [{description: 'Design', qty: 1, rate: 60000, cost: 20000}, {description: 'Build', qty: 1, rate: 120000, cost: 40000}]},
    {id: U(52), title: 'MG-INV-001', kind: 'Invoice', company_id: U(1), issued: d(-45), due_on: d(-30), body: 'Retainer month 1', quantity: 1, rate: 100000, created_at: at(-45)},
    {id: U(53), title: 'MG-INV-002', kind: 'Invoice', company_id: U(2), issued: d(-5), due_on: d(10), body: 'Logo', quantity: 2, rate: 15000, created_at: at(-5)},
  ];
  const payments = [{id: U(61), title: 'RCPT-1', bill_id: U(52), issued: d(-25), amount: 40000, method: 'UPI', reference: 'UTR123', created_at: at(-25)}];
  const costs = [{id: U(71), title: 'Hosting', vendor: 'Cloudflare', issued: d(-7), amount: 2000, body: 'Monthly', created_at: at(-7)}];
  const projects = [{id: U(81), title: 'Saffron site', company_id: U(1), owner: 'Nandini', due_on: d(14), status: 'In progress', body: 'Phase 1', created_at: at(-9)}];
  const designs = [{id: U(82), title: 'Saffron logo', company_id: U(1), project_id: U(81), owner: 'Ria', status: 'Client review', revision: 'R2', created_at: at(-8)}];
  const jobs = [{id: U(83), title: 'Menu cards', company_id: U(1), project_id: U(81), vendor: 'PrintCo', quantity: 500, due_on: d(5), status: 'Queued', created_at: at(-4)}];
  const books = [{id: U(84), title: 'Cookbook', company_id: U(1), author: 'Asha', status: 'Editing', created_at: at(-15)}];
  const meetings = [{id: U(91), title: 'Saffron review', lead_id: U(21), starts_at: ts(0, '15:00'), status: 'Scheduled', location: 'Zoom', created_at: at(-2)},
    {id: U(92), title: 'Lotus intro', lead_id: U(22), starts_at: ts(2, '11:30'), status: 'Scheduled', created_at: at(-1)}];
  const calls = [{id: U(93), title: 'Intro call', lead_id: U(22), starts_at: ts(-1, '12:00'), status: 'Completed', direction: 'Outbound', created_at: at(-1)}];
  const emails = [{id: U(94), title: 'Quote follow-up', lead_id: U(21), sender: 'asha@saffron.test', recipient: 'hello@meridiangray.test', folder: 'Inbox', body: 'Can we talk?', created_at: at(-1)}];
  const notes = [{id: U(95), lead_id: U(21), body: 'Wants Razorpay checkout', created_at: at(-3)}];
  const cases = [{id: U(96), title: 'Site slow', lead_id: U(24), status: 'Open', priority: 'High', created_at: at(-2)}];
  const articles = [{id: U(97), title: 'How we quote', category: 'Sales', status: 'Published', body: 'Steps', created_at: at(-30)}];
  const team = [{id: U(98), title: 'Ria', role: 'Designer', funnel: 'food-beverage', email: 'ria@meridiangray.test', created_at: at(-60)}];
  const rules = [{id: U(99), title: 'Ask for review', event: 'Project delivered', action: 'Ask client for a review', delay_days: 3, enabled: true, created_at: at(-60)}];
  const pages = [{id: U(101), title: 'Sales playbook', kind: 'page', body: 'Hello', content: {blocks: [{id: 'b1', type: 'p', html: 'Hello', indent: 0}]}, created_at: at(-5), updated_at: at(-1)}];
  const sheets = [{id: U(102), title: 'Vendors', page_id: U(101), revision: 1, content: {columns: ['Name', 'City'], rows: [['PrintCo', 'Pune']]}, created_at: at(-5)}];
  const store = {crm_companies: companies, crm_contacts: contacts, crm_leads: leads, crm_tasks: tasks, crm_opportunities: opportunities,
    crm_bills: bills, crm_payments: payments, crm_costs: costs, crm_projects: projects, crm_designs: designs, crm_jobs: jobs, crm_books: books,
    crm_meetings: meetings, crm_calls: calls, crm_emails: emails, crm_notes: notes, crm_cases: cases, crm_articles: articles, crm_team: team,
    crm_rules: rules, crm_pages: pages, crm_sheets: sheets, crm_updates: [], crm_db_rows: [], crm_api_events: [],
    crm_members: [{user_id: 'u1', role: 'owner', email: 'founder@example.test'}], crm_settings: []};
  return store;
}
