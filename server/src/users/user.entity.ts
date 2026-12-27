import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

export type Role = 'admin' | 'user';

// Типы колонок указаны явно: так сущность не зависит от метаданных декораторов
@Entity('users')
export class User {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ type: 'text', unique: true })
  username!: string;

  @Column({ type: 'text' })
  passwordHash!: string;

  @Column({ type: 'text' })
  role!: Role;

  @Column({ type: 'integer', nullable: true })
  uid!: number | null;

  @Column({ type: 'integer', nullable: true })
  gid!: number | null;

  /** Увеличение делает все выданные токены недействительными */
  @Column({ type: 'integer', default: 0 })
  tokenVersion!: number;

  @CreateDateColumn()
  createdAt!: Date;
}
