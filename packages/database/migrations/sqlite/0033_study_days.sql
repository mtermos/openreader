CREATE TABLE `study_days` (
	`user_id` text NOT NULL,
	`day` text NOT NULL,
	`language` text NOT NULL,
	`listened_seconds` integer DEFAULT 0 NOT NULL,
	`answers` integer DEFAULT 0 NOT NULL,
	`correct_answers` integer DEFAULT 0 NOT NULL,
	`carried_over` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`user_id`, `day`, `language`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "study_days_nonnegative" CHECK("study_days"."listened_seconds" >= 0 and "study_days"."answers" >= 0 and "study_days"."correct_answers" >= 0)
);
--> statement-breakpoint
-- The listening and review streaks were a count and a last day inside the
-- preferences row. Each becomes the days it stood for.
INSERT INTO `study_days` (`user_id`, `day`, `language`, `carried_over`)
WITH RECURSIVE
	`prefs` AS (
		SELECT `user_id`, CASE WHEN json_valid(`data_json`) THEN `data_json` ELSE '{}' END AS `data` FROM `user_preferences`
	),
	`streaks` AS (
		SELECT `user_id`, json_extract(`data`, '$.listeningStreak.lastDay') AS `last_day`, json_extract(`data`, '$.listeningStreak.streak') AS `days` FROM `prefs`
		UNION ALL
		SELECT `user_id`, json_extract(`data`, '$.wordReview.lastDay'), json_extract(`data`, '$.wordReview.streak') FROM `prefs`
	),
	`span`(`user_id`, `day`, `remaining`) AS (
		SELECT `user_id`, `last_day`, min(`days`, 3650) FROM `streaks`
		WHERE typeof(`last_day`) = 'text' AND date(`last_day`) = `last_day` AND typeof(`days`) IN ('integer', 'real') AND `days` >= 1
		UNION ALL
		SELECT `user_id`, date(`day`, '-1 day'), `remaining` - 1 FROM `span` WHERE `remaining` >= 2
	)
SELECT DISTINCT `user_id`, `day`, 'other', 1 FROM `span`;
--> statement-breakpoint
-- The daily goal kept only its latest day's seconds.
INSERT INTO `study_days` (`user_id`, `day`, `language`, `listened_seconds`)
SELECT `user_id`, json_extract(`data`, '$.listeningGoal.day'), 'other', min(86400, CAST(json_extract(`data`, '$.listeningGoal.seconds') AS integer))
FROM (SELECT `user_id`, CASE WHEN json_valid(`data_json`) THEN `data_json` ELSE '{}' END AS `data` FROM `user_preferences`)
WHERE typeof(json_extract(`data`, '$.listeningGoal.day')) = 'text'
	AND date(json_extract(`data`, '$.listeningGoal.day')) = json_extract(`data`, '$.listeningGoal.day')
	AND typeof(json_extract(`data`, '$.listeningGoal.seconds')) IN ('integer', 'real')
	AND json_extract(`data`, '$.listeningGoal.seconds') >= 1
ON CONFLICT (`user_id`, `day`, `language`) DO UPDATE SET `listened_seconds` = excluded.`listened_seconds`;
--> statement-breakpoint
-- The chosen goal stays a preference. Counts and quiz scores leave the row.
UPDATE `user_preferences`
SET `data_json` = json_set(`data_json`, '$.listeningGoalMinutes', min(1440, max(0, CAST(json_extract(`data_json`, '$.listeningGoal.minutes') AS integer))))
WHERE CASE WHEN json_valid(`data_json`) THEN typeof(json_extract(`data_json`, '$.listeningGoal.minutes')) IN ('integer', 'real') ELSE 0 END;
--> statement-breakpoint
UPDATE `user_preferences`
SET `data_json` = json_remove(`data_json`, '$.listeningStreak', '$.listeningGoal', '$.wordReview', '$.sectionQuizzes')
WHERE json_valid(`data_json`);
