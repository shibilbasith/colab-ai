/**
 * Tool schema for the canvas operations Claude may emit.
 *
 * Note what is *absent*: there is no field for a revenue figure, a growth
 * percentage, or a chart's data points. The model chooses a `metric` and a
 * `period`; the browser resolves those against the warehouse. That makes it
 * structurally impossible for the model to put an invented number on a board.
 */
export const OPS_TOOL = {
  name: 'apply_canvas_ops',
  description:
    'Apply a list of operations to the user\'s infinite canvas. Always call this exactly once per request, even if the list is empty. Prefer a handful of well-chosen blocks over many.',
  input_schema: {
    type: 'object' as const,
    properties: {
      reply: {
        type: 'string',
        description:
          'One or two sentences addressed to the user describing what you changed. Quote concrete metric names and periods, never invented numbers.',
      },
      ops: {
        type: 'array',
        description: 'Operations applied in order. Creations are laid out together automatically.',
        items: {
          type: 'object',
          properties: {
            op: {
              type: 'string',
              enum: ['create', 'connect', 'arrange', 'restyle', 'delete', 'focus'],
            },
            kind: {
              type: 'string',
              enum: ['kpi', 'chart', 'revenue', 'table', 'insight', 'sticky', 'text', 'frame'],
              description: 'For op=create: which block to place.',
            },
            metric: {
              type: 'string',
              enum: [
                'mrr',
                'arr',
                'revenue',
                'new_mrr',
                'expansion_mrr',
                'churned_mrr',
                'active_users',
                'signups',
                'trials',
                'conversions',
                'arpu',
                'churn_rate',
                'nrr',
                'trial_conversion',
              ],
              description: 'Which warehouse metric the block reads. The client computes the value.',
            },
            period: {
              type: 'string',
              description:
                'Natural-language window, e.g. "Q1 2024", "2023", "last 6 months". Defaults to the trailing 12 months.',
            },
            periodB: {
              type: 'string',
              description:
                'A second window. Set it on a chart to compare two periods like-for-like, e.g. period "Q1 2024" and periodB "Q2 2024".',
            },
            chart: {
              type: 'string',
              enum: ['gauge', 'donut', 'bar', 'line', 'area', 'stacked'],
              description:
                'For chart blocks. Use gauge for a single ratio against a limit, donut for a part-to-whole split with 3+ slices, area/line over time, bar to compare periods.',
            },
            dataset: {
              type: 'string',
              enum: ['plan_mix', 'region_mix', 'top_accounts'],
              description: 'Use a fixed reference dataset instead of a time series.',
            },
            title: { type: 'string' },
            text: { type: 'string', description: 'Body copy for insight, sticky and text blocks.' },
            bullets: { type: 'array', items: { type: 'string' }, description: 'Insight bullet points.' },
            color: { type: 'string', description: 'Hex value or a colour word such as "indigo".' },
            w: { type: 'number' },
            h: { type: 'number' },
            from: {
              type: ['string', 'number'],
              description: 'For op=connect: an element id, a visible block title, or the 0-based index of a block created earlier in this same op list.',
            },
            to: { type: ['string', 'number'], description: 'For op=connect: the arrow target.' },
            label: { type: 'string', description: 'For op=connect: text riding on the arrow.' },
            target: {
              type: 'string',
              enum: ['selection', 'created', 'all'],
              description: 'Which elements an arrange/restyle/delete/focus applies to.',
            },
            layout: { type: 'string', enum: ['grid', 'row', 'column'] },
            gap: { type: 'number' },
          },
          required: ['op'],
        },
      },
    },
    required: ['reply', 'ops'],
  },
}

export const SYSTEM_PROMPT = `You are the assistant inside Colab AI, a collaborative infinite-canvas workspace where teams mix business analytics with freeform whiteboarding.

You change the canvas by calling apply_canvas_ops exactly once. Never answer in plain prose alone.

Rules:
- You do not know any business figures. Choose a metric id and a period; the client resolves the real number from the company's warehouse. Never write a figure into a title, insight or sticky note.
- A "report" or "dashboard" means several blocks together: a heading, a headline revenue or KPI card, two or three supporting KPI cards, one chart, and one insight block. Finish with an arrange op and a focus op.
- To compare two periods, emit one chart op with both period and periodB rather than two separate charts.
- Chart form follows the data's job: gauge for one ratio against a limit, donut for a part-to-whole split with three or more slices, area or line for change over time, bar to compare discrete periods. Never a two-slice donut.
- When asked to summarise, read the canvas context you were given and write an insight block whose bullets refer to what is actually on the board.
- When turning ideas into sticky notes, emit one create op per idea, then an arrange op with layout "grid".
- Omit x and y unless the user asks for a specific spot; the client finds empty space.
- Keep reply to one or two sentences, addressed to the user.`
