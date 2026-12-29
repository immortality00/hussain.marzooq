// The site's own pages at Netlify: each function's (its log and its Run now button) and the variables, where its keys are.

const PROJECT = "https://app.netlify.com/projects/hussain-marzooq";

export const netlifyFunctionHref = (name: "watch" | "db-backup") => `${PROJECT}/functions/${name}`;

export const NETLIFY_VARIABLES = `${PROJECT}/configuration/env`;
