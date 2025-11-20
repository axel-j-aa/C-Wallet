import { Module } from "@nestjs/common"; import { TokensService } from "./tokens.service"; import { JwtGuard } from "./tokens.guard";
@Module({providers:[TokensService,JwtGuard],exports:[TokensService,JwtGuard]}) export class SecurityModule{}
