export const schema = (summary: string, tag: string) => ({
  schema: {
    summary,
    tags: [tag],
    response: { '4xx': { type: 'object', properties: { error: { type: 'string' } } } },
  },
});
