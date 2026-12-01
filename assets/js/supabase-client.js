import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.120.0?bundle';

const projectUrl = 'https://azughoqycdwbuvluuoqk.supabase.co';
const publishableKey = 'sb_publishable_4EPjUcNEjYo0LpizXpj93A_qPAGeyn7';

export const supabase = createClient(projectUrl, publishableKey);
