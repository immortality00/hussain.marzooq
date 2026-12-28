// The site's own functions at Netlify, where each one's page has its log and its Run now button.

const PROJECT = "https://app.netlify.com/projects/hussain-marzooq";

export const netlifyFunctionHref = (name: "watch" | "db-backup") => `${PROJECT}/functions/${name}`;
