import { Injectable, UnauthorizedException } from "@nestjs/common"; import { createRemoteJWKSet, jwtVerify } from "jose";
@Injectable() export class TokensService { private jwks=createRemoteJWKSet(new URL(process.env.AUTH_JWKS_URL!));
  async verify(token:string){ try{ const {payload}=await jwtVerify(token,this.jwks,{issuer:process.env.AUTH_ISSUER,audience:process.env.AUTH_AUDIENCE}); return payload; }
  catch{ throw new UnauthorizedException("Invalid or expired token"); } } }
