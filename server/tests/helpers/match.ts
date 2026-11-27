import { createUser, day, requestBody, uniquePlace } from './api';

/** Two travellers who have both accepted: chat unlocked, shared trip created. */
export async function mutualMatch() {
  const place = uniquePlace();
  const a = await createUser({ name: 'Kabir Singh' });
  const b = await createUser({ name: 'Zoya Ali' });
  await a.post('/api/matching/requests', requestBody(place));
  const created = await b.post(
    '/api/matching/requests',
    requestBody({ ...place, startDate: day(62), endDate: day(68) }),
  );
  const matchId: string = created.body.data.match.id;
  await a.post(`/api/matches/${matchId}/decision`, { decision: 'ACCEPT' });
  const mutual = await b.post(`/api/matches/${matchId}/decision`, { decision: 'ACCEPT' });
  return { a, b, matchId, tripId: mutual.body.data.sharedTripId as string, place };
}
