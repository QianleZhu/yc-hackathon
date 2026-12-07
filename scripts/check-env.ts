/**
 * Local config & connectivity check for Pillow (Alibaba Cloud Bailian + Supabase).
 *
 * Usage:
 *   pnpm check:ai          # offline config audit (no network)
 *   pnpm check:ai --ping   # also test Bailian LLM & Supabase notes table
 */
import { loadEnv } from '../agent/env';

loadEnv();

import {
  getDashScopeConfig,
  resolveAiProvider,
} from '../src/lib/ai/dashscope';
import { brainModel, brainProvider, pingBrain } from '../agent/brain';
import { createClient } from '@supabase/supabase-js';

function mask(secret: string | undefined): string {
  const s = (secret || '').trim();
  if (!s) return '(NOT SET)';
  if (s.length <= 8) return `${s.slice(0, 2)}***`;
  return `${s.slice(0, 4)}...${s.slice(-4)} (len=${s.length})`;
}

async function main() {
  const doPing = process.argv.includes('--ping');
  const ds = getDashScopeConfig();
  const webProvider = resolveAiProvider();
  const agentProvider = brainProvider();
  const agentMdl = brainModel();
  const hocuspocusUrl =
    process.env.NEXT_PUBLIC_HOCUSPOCUS_URL || 'ws://localhost:1234 (default)';
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    '';

  console.log('=== Pillow 本地配置检查 ===');
  console.log(`Hocuspocus URL : ${hocuspocusUrl}`);
  console.log(`Supabase URL   : ${supabaseUrl || '(NOT SET)'}`);
  console.log(`Supabase Key   : ${mask(supabaseKey)}`);
  console.log('');
  console.log(`Web /api/ai    : provider=${webProvider}`);
  console.log(`  Base URL     : ${ds.baseUrl}`);
  console.log(`  API Key      : ${mask(ds.apiKey)}`);
  console.log(`  LLM Model    : ${ds.model}`);
  console.log(
    `  ASR Model    : ${ds.asrModel}${ds.asrLanguage ? ` (lang=${ds.asrLanguage})` : ' (auto-lang)'}`
  );
  console.log(`Agent Brain    : provider=${agentProvider}, model=${agentMdl}`);

  const missing: string[] = [];
  if (!supabaseUrl) missing.push('NEXT_PUBLIC_SUPABASE_URL');
  if (!supabaseKey) missing.push('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  if (webProvider === 'dashscope' && !ds.apiKey && process.env.AI_MOCK !== '1') {
    missing.push('DASHSCOPE_API_KEY');
  }

  if (missing.length > 0) {
    console.log('');
    console.log(`尚缺必配项: ${missing.join(', ')}`);
  } else {
    console.log('');
    console.log('所有必配项已填写。');
  }

  if (!doPing) {
    console.log('提示: 填完密钥后运行 `pnpm check:ai --ping` 验证真实连通性。');
    return;
  }

  console.log('\n=== 连通性实测 (--ping) ===');

  if (supabaseUrl && supabaseKey) {
    try {
      const sb = createClient(supabaseUrl, supabaseKey, {
        auth: { persistSession: false },
      });
      const { data, error } = await sb
        .from('notes')
        .select('id')
        .limit(1);
      if (error) throw error;
      console.log(`Supabase notes : OK (sample rows=${data?.length ?? 0})`);
    } catch (err) {
      console.error(
        `Supabase notes : FAILED (${err instanceof Error ? err.message : err})`
      );
      process.exitCode = 1;
    }
  } else {
    console.log('Supabase notes : SKIPPED (missing URL/Key)');
  }

  if (ds.apiKey || agentProvider !== 'dashscope') {
    try {
      const reply = await pingBrain();
      console.log(`AI Brain ping  : OK (reply="${reply}")`);
    } catch (err) {
      console.error(
        `AI Brain ping  : FAILED (${err instanceof Error ? err.message : err})`
      );
      process.exitCode = 1;
    }
  } else {
    console.log('AI Brain ping  : SKIPPED (missing DASHSCOPE_API_KEY)');
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
