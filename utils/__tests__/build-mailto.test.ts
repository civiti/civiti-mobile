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

it('writes a petition that links to the photos', () => {
  expect(buildEmailParts({ authority, issue })).toEqual({
    to: 'p@x.ro',
    subject: 'Petiție - [NUMELE TĂU COMPLET] - Groapă în asfalt',
    body: `Către: Primăria Sectorului 2

Subsemnatul/a [NUMELE TĂU COMPLET], cu domiciliul în [ADRESA TA DE DOMICILIU], vă adresez următoarea petiție:

Problemă: Groapă în asfalt
Locație: Strada Test 1, Sector 2

O groapă mare lângă trecere.

Copiii trec zilnic pe aici.

Vă solicit să luați măsurile necesare pentru remedierea acestei probleme în cel mai scurt timp posibil.

Cele 2 fotografii care documentează problema pot fi văzute la adresa de mai jos.
Documentație completă: https://civiti.ro/issue/abc

Conform O.G. 27/2002, vă rog să îmi comunicați numărul de înregistrare al petiției și răspunsul în termenul legal de 30 de zile.

Cu stimă,
[NUMELE TĂU COMPLET]
Telefon: [NUMĂRUL TĂU DE TELEFON]`,
  });
});
