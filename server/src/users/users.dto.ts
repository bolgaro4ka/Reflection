import { IsIn, IsString, Length, Matches } from 'class-validator';
import type { Role } from './user.entity.js';

export class CreateUserDto {
  // имя попадает в пути и команды useradd, поэтому набор символов строгий
  @Matches(/^[a-z][a-z0-9_-]{2,25}$/, { message: 'Имя: 3-26 символов, a-z, 0-9, _ и -, начинается с буквы' })
  username!: string;

  @IsString()
  @Length(8, 128)
  password!: string;

  @IsIn(['admin', 'user'])
  role!: Role;
}

export class PasswordDto {
  @IsString()
  @Length(8, 128)
  password!: string;
}
