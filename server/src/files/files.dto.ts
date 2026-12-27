import { IsIn, IsNumber, IsOptional, IsString, MaxLength } from 'class-validator';
import type { Scope } from './context.service.js';

export class PathDto {
  /** Путь от корня области, например /docs/a.txt */
  @IsString()
  @MaxLength(4096)
  path!: string;

  /** system: вся файловая система (только admin) */
  @IsOptional()
  @IsIn(['home', 'system'])
  scope?: Scope;
}

export class MoveDto extends PathDto {
  @IsString()
  @MaxLength(4096)
  to!: string;
}

export class WriteDto extends PathDto {
  @IsString()
  content!: string;

  /** mtime, полученный при открытии: защищает от затирания чужих изменений */
  @IsOptional()
  @IsNumber()
  expectedMtime?: number;
}

export class RemoveDto extends PathDto {
  @IsOptional()
  @IsIn(['true', 'false'])
  permanent?: 'true' | 'false';
}

export class UploadDto extends PathDto {
  @IsOptional()
  @IsIn(['true', 'false'])
  overwrite?: 'true' | 'false';
}
