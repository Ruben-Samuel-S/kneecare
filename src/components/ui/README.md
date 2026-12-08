# components/ui

shadcn/ui components live here. Add new ones with:

```bash
npx shadcn@latest add <component>
```

After adding, check two things:

1. The import of `cn` must be `@/lib/utils`.
2. Our `accent` token is the vivid brand cyan (`#00B0F0`), not shadcn's subtle grey. Replace
   `hover:bg-accent hover:text-accent-foreground` with `hover:bg-muted hover:text-foreground`.
