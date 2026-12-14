// Runs the README query for the given users: node scripts/query-users.mjs [url] [names...]
const url = process.argv[2] ?? 'http://localhost:3000/graphql';
const names = process.argv.slice(3);
if (names.length === 0) names.push('Alice', 'Bob', 'Charlie');

const query = `query User($name: String!) {
  user(name: $name) {
    name
    accounts {
      currency
      balance
      available
      transactions { amount status createdAt }
    }
    monthlyStats {
      month
      currency
      income
      expense
      count
    }
  }
}`;

for (const name of names) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables: { name } }),
  });
  console.log(`### ${name}\n\n\`\`\`json\n${JSON.stringify(await res.json(), null, 2)}\n\`\`\`\n`);
}
