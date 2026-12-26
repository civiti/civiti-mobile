import type { IssueDetailResponse } from '@/types/issues';
import { buildEmailParts } from '@/utils/build-mailto';

const authority = { authorityId: 'a1', name: 'Primăria Sectorului 2', email: 'p@x.ro', isPredefined: true };
const issue = {
  id: 'abc',
  title: 'Groapă în asfalt',
  description: 'O groapă mare lângă trecere.',
  address: 'Strada Test 1',
  district: 'Sector 2',
  communityImpact: 'Copiii trec zilnic pe aici.',
  desiredOutcome: null,
  photos: [{}, {}],
} as IssueDetailResponse;

it('writes a petition that names its attached photos', () => {
  expect(buildEmailParts({ authority, issue, attachedPhotos: 2 })).toEqual({
    to: 'p@x.ro',
    subject: 'Petiție - [NUMELE TĂU COMPLET] - Groapă în asfalt',
    body: `Către: Primăria Sectorului 2

Subsemnatul/a [NUMELE TĂU COMPLET], cu domiciliul în [ADRESA TA DE DOMICILIU], vă adresez următoarea petiție:

Problemă: Groapă în asfalt
Locație: Strada Test 1, Sector 2

O groapă mare lângă trecere.

Copiii trec zilnic pe aici.

Vă solicit să luați măsurile necesare pentru remedierea acestei probleme în cel mai scurt timp posibil.

Atașez 2 fotografii care documentează problema.

Conform O.G. 27/2002, vă rog să îmi comunicați numărul de înregistrare al petiției și răspunsul în termenul legal de 30 de zile.

Cu stimă,
[NUMELE TĂU COMPLET]
Telefon: [NUMĂRUL TĂU DE TELEFON]`,
  });
});

it('says the right thing about a single photo', () => {
  const { body } = buildEmailParts({ authority, issue, attachedPhotos: 1 });
  expect(body).toContain('\n\nAtașez o fotografie care documentează problema.\n\n');
});

// Authorities set aside petitions that send them to a website.
it.each([0, 1, 2])('holds no link, with %i attached photos', (attachedPhotos) => {
  const { body } = buildEmailParts({ authority, issue, attachedPhotos });
  expect(body).not.toMatch(/https?:|www\.|civiti\.ro/i);
});

it('mentions no photos when none travel with the email', () => {
  const { body } = buildEmailParts({ authority, issue, attachedPhotos: 0 });
  expect(body).not.toMatch(/fotografi/i);
  expect(body).toContain('cel mai scurt timp posibil.\n\nConform O.G. 27/2002');
});
