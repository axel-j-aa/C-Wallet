import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common"; import { TokensService } from "./tokens.service";
@Injectable() export class JwtGuard implements CanActivate { constructor(private readonly tokens:TokensService){} async canActivate(ctx:ExecutionContext){ const req=ctx.switchToHttp().getRequest();
  const a=req.headers["authorization"] as string|undefined; if(!a||!a.startsWith("Bearer ")) throw new UnauthorizedException("Missing Bearer token"); req.user=await this.tokens.verify(a.slice(7)); return true; } }
