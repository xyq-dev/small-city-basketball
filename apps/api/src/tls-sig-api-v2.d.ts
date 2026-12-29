declare module 'tls-sig-api-v2' {
  export class Api {
    constructor(sdkAppId: number, secret: string);
    genUserSig(user: string, expiresInSeconds: number): string;
    genPrivateMapKeyWithStringRoomID(
      user: string,
      expiresInSeconds: number,
      room: string,
      privilegeMap: number,
    ): string;
  }
}
