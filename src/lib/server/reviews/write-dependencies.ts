import type { ObjectId } from 'mongodb';
import type { BarReview, BarReviewUpdate, ReviewChangeLogEntry } from '#lib/types/bar-review.js';
import type { AuditEventInput } from '#lib/server/audit.js';
import type { VerifiedMapPosition } from '#lib/types/place-suggestion.js';
import type {
	ReviewImageUploadOptions,
	ReviewImageUploadPipelineResult,
	ReviewImageUploadResult
} from '#lib/server/review-images.js';

export interface ReviewEditorContext {
	username: string;
	ip: string;
}
export interface EditReviewContext extends ReviewEditorContext {
	/** When set, the edit fails with `precondition_failed` unless the stored version matches. */
	expectedUpdatedAt?: Date;
}
export interface ReviewWriteDependencies {
	loadValidUsernames(authors: string[]): Promise<string[]>;
	isSlugReserved(slug: string, excludeId?: ObjectId): Promise<boolean>;
	loadPlaceSelection(id: string): Promise<VerifiedMapPosition | null>;
	uploadImage(
		image: FormDataEntryValue | null,
		options: ReviewImageUploadOptions
	): Promise<ReviewImageUploadPipelineResult>;
	cleanupImage(upload: ReviewImageUploadResult | null): void;
	audit(event: AuditEventInput): Promise<void>;
	now(): Date;
}
export interface CreateReviewDependencies extends ReviewWriteDependencies {
	insertReview(review: BarReview): Promise<unknown>;
}
export interface EditReviewDependencies extends ReviewWriteDependencies {
	findReview(id: ObjectId): Promise<BarReview | null>;
	/** Updates only when `updatedAt` still equals `expectedUpdatedAt`. */
	updateReview(
		id: ObjectId,
		update: BarReviewUpdate & { changeLog: ReviewChangeLogEntry[] },
		expectedUpdatedAt: Date
	): Promise<{ matchedCount: number }>;
	invalidatePublicViews(): void;
}
