# ClearApprove for Confluence Cloud

100% Atlassian Forge ("Runs on Atlassian") document approval workflows, one-click multi-space assignment, versioned read confirmations, and ISO 27001 / SOC 2 compliance audit trails for Confluence Cloud.

## Scripts
```bash
npm install
npm run verify      # TypeScript typecheck + Vitest unit tests
npm run lint:forge  # Run Forge CLI lint (requires forge login)
```

## Register & Deploy (Atlassian Forge)
```bash
forge login
forge register ClearApprove
forge lint
forge deploy -e development
forge install -e development --product confluence
# After smoke-testing on your dev Confluence site:
forge deploy -e production
```

## Public Website & Legal Docs
All static GitHub Pages files live in `docs/` (ready to publish on `https://dayinportugal-coder.github.io/clearapprove/`).
