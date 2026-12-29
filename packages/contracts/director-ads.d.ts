/** Version-bound public copy. Operator may pre-authorize a local creative by digest. */
export interface DirectorAd {
  publicationId: string;
  brand: string;
  title: string;
  endsAt: string;
  mediaSha256: string | null;
}
export interface DirectorAds {
  items: DirectorAd[];
  serverTime: string;
}
