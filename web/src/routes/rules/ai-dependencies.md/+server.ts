// SPDX-License-Identifier: Apache-2.0
// /rules/ai-dependencies.md — the rule for coding agents as a plain file, so
// it can be appended to AGENTS.md or CLAUDE.md with one command (spec 0017).
import { agentRules } from '../../../../../mcp/src/agent-rules';
import { PUBLIC_SITE } from '$lib/replacements';

export const prerender = true;

export const GET = () => new Response(agentRules(PUBLIC_SITE), { headers: { 'content-type': 'text/markdown; charset=utf-8' } });
