import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/http/responses';
import { getInvitationPreview } from '@/services/staff';

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const preview = await getInvitationPreview(token);
    if (!preview) {
      return NextResponse.json({ error: 'Invitation not found.' }, { status: 404 });
    }
    return NextResponse.json({ invitation: preview });
  } catch (err) {
    return jsonError(err);
  }
}
