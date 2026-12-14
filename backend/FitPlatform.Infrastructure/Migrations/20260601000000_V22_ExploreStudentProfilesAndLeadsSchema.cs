using FitPlatform.Infrastructure.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace FitPlatform.Infrastructure.Migrations
{
    /// <summary>
    /// As tabelas do Explorar (StudentProfiles, TrainerFollowers, SavedTrainers) e de leads
    /// (TrainerLeads) já estavam no modelo do EF, mas só eram criadas pelos scripts manuais em
    /// Migrations/_scripts. Bancos criados apenas por migrations ficavam sem elas e quebravam
    /// /api/auth/me do aluno, o Explorar, os leads e o painel do owner.
    /// Idempotente: não faz nada nos bancos onde os scripts manuais já foram aplicados.
    /// </summary>
    [DbContext(typeof(AppDbContext))]
    [Migration("20260601000000_V22_ExploreStudentProfilesAndLeadsSchema")]
    public partial class V22_ExploreStudentProfilesAndLeadsSchema : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(
                """
                IF OBJECT_ID(N'[StudentProfiles]', N'U') IS NULL
                BEGIN
                    CREATE TABLE [StudentProfiles] (
                        [Id] uniqueidentifier NOT NULL,
                        [UserId] uniqueidentifier NOT NULL,
                        [FullName] nvarchar(max) NOT NULL,
                        [Phone] nvarchar(max) NULL,
                        [BirthDate] datetime2 NULL,
                        [City] nvarchar(450) NULL,
                        [State] nvarchar(450) NULL,
                        [Neighborhood] nvarchar(max) NULL,
                        [Goal] nvarchar(max) NULL,
                        [Interests] nvarchar(max) NULL,
                        [TrainingLevel] nvarchar(max) NULL,
                        [PreferredTrainingMode] nvarchar(max) NULL,
                        [ProfilePhotoUrl] nvarchar(max) NULL,
                        [AccountStatus] int NOT NULL CONSTRAINT [DF_StudentProfiles_AccountStatus] DEFAULT (1),
                        [CreatedAt] datetime2 NOT NULL,
                        [UpdatedAt] datetime2 NOT NULL,
                        CONSTRAINT [PK_StudentProfiles] PRIMARY KEY ([Id]),
                        CONSTRAINT [FK_StudentProfiles_Users_UserId] FOREIGN KEY ([UserId]) REFERENCES [Users] ([Id])
                    );
                    CREATE UNIQUE INDEX [IX_StudentProfiles_UserId] ON [StudentProfiles] ([UserId]);
                    CREATE INDEX [IX_StudentProfiles_City_State] ON [StudentProfiles] ([City], [State]);
                END
                """);

            migrationBuilder.Sql(
                """
                IF OBJECT_ID(N'[TrainerFollowers]', N'U') IS NULL
                BEGIN
                    CREATE TABLE [TrainerFollowers] (
                        [Id] uniqueidentifier NOT NULL,
                        [TrainerId] uniqueidentifier NOT NULL,
                        [StudentProfileId] uniqueidentifier NOT NULL,
                        [CreatedAt] datetime2 NOT NULL,
                        [UpdatedAt] datetime2 NOT NULL,
                        CONSTRAINT [PK_TrainerFollowers] PRIMARY KEY ([Id]),
                        CONSTRAINT [FK_TrainerFollowers_Trainers_TrainerId] FOREIGN KEY ([TrainerId]) REFERENCES [Trainers] ([Id]),
                        CONSTRAINT [FK_TrainerFollowers_StudentProfiles_StudentProfileId] FOREIGN KEY ([StudentProfileId]) REFERENCES [StudentProfiles] ([Id])
                    );
                    CREATE UNIQUE INDEX [IX_TrainerFollowers_TrainerId_StudentProfileId] ON [TrainerFollowers] ([TrainerId], [StudentProfileId]);
                    CREATE INDEX [IX_TrainerFollowers_StudentProfileId] ON [TrainerFollowers] ([StudentProfileId]);
                END
                """);

            migrationBuilder.Sql(
                """
                IF OBJECT_ID(N'[SavedTrainers]', N'U') IS NULL
                BEGIN
                    CREATE TABLE [SavedTrainers] (
                        [Id] uniqueidentifier NOT NULL,
                        [TrainerId] uniqueidentifier NOT NULL,
                        [StudentProfileId] uniqueidentifier NOT NULL,
                        [CreatedAt] datetime2 NOT NULL,
                        [UpdatedAt] datetime2 NOT NULL,
                        CONSTRAINT [PK_SavedTrainers] PRIMARY KEY ([Id]),
                        CONSTRAINT [FK_SavedTrainers_Trainers_TrainerId] FOREIGN KEY ([TrainerId]) REFERENCES [Trainers] ([Id]),
                        CONSTRAINT [FK_SavedTrainers_StudentProfiles_StudentProfileId] FOREIGN KEY ([StudentProfileId]) REFERENCES [StudentProfiles] ([Id])
                    );
                    CREATE UNIQUE INDEX [IX_SavedTrainers_TrainerId_StudentProfileId] ON [SavedTrainers] ([TrainerId], [StudentProfileId]);
                    CREATE INDEX [IX_SavedTrainers_StudentProfileId] ON [SavedTrainers] ([StudentProfileId]);
                END
                """);

            migrationBuilder.Sql(
                """
                IF OBJECT_ID(N'[TrainerLeads]', N'U') IS NULL
                BEGIN
                    CREATE TABLE [TrainerLeads] (
                        [Id] uniqueidentifier NOT NULL,
                        [TrainerId] uniqueidentifier NOT NULL,
                        [StudentProfileId] uniqueidentifier NULL,
                        [Name] nvarchar(max) NOT NULL,
                        [Email] nvarchar(max) NOT NULL,
                        [Phone] nvarchar(max) NULL,
                        [Goal] nvarchar(max) NULL,
                        [Message] nvarchar(max) NULL,
                        [Status] int NOT NULL CONSTRAINT [DF_TrainerLeads_Status] DEFAULT (1),
                        [Source] int NOT NULL CONSTRAINT [DF_TrainerLeads_Source] DEFAULT (1),
                        [CreatedAt] datetime2 NOT NULL,
                        [UpdatedAt] datetime2 NOT NULL,
                        CONSTRAINT [PK_TrainerLeads] PRIMARY KEY ([Id]),
                        CONSTRAINT [FK_TrainerLeads_Trainers_TrainerId] FOREIGN KEY ([TrainerId]) REFERENCES [Trainers] ([Id]),
                        CONSTRAINT [FK_TrainerLeads_StudentProfiles_StudentProfileId] FOREIGN KEY ([StudentProfileId]) REFERENCES [StudentProfiles] ([Id])
                    );
                    CREATE INDEX [IX_TrainerLeads_TrainerId] ON [TrainerLeads] ([TrainerId]);
                    CREATE INDEX [IX_TrainerLeads_Status] ON [TrainerLeads] ([Status]);
                    CREATE INDEX [IX_TrainerLeads_StudentProfileId] ON [TrainerLeads] ([StudentProfileId]);
                END
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("IF OBJECT_ID(N'[TrainerLeads]', N'U') IS NOT NULL DROP TABLE [TrainerLeads];");
            migrationBuilder.Sql("IF OBJECT_ID(N'[SavedTrainers]', N'U') IS NOT NULL DROP TABLE [SavedTrainers];");
            migrationBuilder.Sql("IF OBJECT_ID(N'[TrainerFollowers]', N'U') IS NOT NULL DROP TABLE [TrainerFollowers];");
            migrationBuilder.Sql("IF OBJECT_ID(N'[StudentProfiles]', N'U') IS NOT NULL DROP TABLE [StudentProfiles];");
        }
    }
}
