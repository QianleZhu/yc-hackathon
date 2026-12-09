import { createClient } from '@supabase/supabase-js';

// 浏览器通过公开密钥访问开发库，笔记的读写范围由 RLS 策略控制。
// 构建阶段可以使用占位值，运行时需要真实的项目 URL 和密钥。
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co',
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key'
);

// Single-user / single-workspace app (hackathon). All notes live here.
export const WORKSPACE_ID = 1;

export interface Note {
  id: number;
  title: string | null;
  updated_at: string;
  workspace_id: number;
}
