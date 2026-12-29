import { supabase } from './clients.js';
import { cleanEmailSettings } from '../shared/emails.js';

/** Email switches (see shared/emails.js). If they cannot be read, every email stays on. */
export async function emailSettings() {
  const { data, error } = await supabase.from('catalog').select('offerings').eq('id', 'emails').maybeSingle();
  if (error) console.error('Email settings lookup failed:', error.message);
  return cleanEmailSettings(data?.offerings);
}

export const emailActions = {
  async saveEmails(user, body) {
    if (user.role !== 'admin') return { status: 403, error: 'Only admins can change emails.' };
    const emails = cleanEmailSettings(body.emails);
    const { error } = await supabase.from('catalog').upsert({ id: 'emails', offerings: emails, updated_at: new Date().toISOString(), updated_by: user.email });
    if (error) throw error;
    return { emails };
  }
};
