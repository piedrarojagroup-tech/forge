#pragma once
#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "GameFramework/Character.h"
#include "GameFramework/GameModeBase.h"
#include "GameFramework/HUD.h"
#include "ForgePlayable.generated.h"

class UProceduralMeshComponent;
class UMaterialInterface;

// Serialized per section so the saved map is self-contained after editor import.
UCLASS()
class FORGEDEMO_API AForgeMesh : public AActor
{
    GENERATED_BODY()
public:
    AForgeMesh();
    UPROPERTY(VisibleAnywhere, Category="FORGE") UProceduralMeshComponent* Surface;
    UPROPERTY(EditAnywhere, Category="FORGE") FString SourceName;
    UPROPERTY(EditAnywhere, Category="FORGE") TArray<FVector> Points;
    UPROPERTY(EditAnywhere, Category="FORGE") TArray<int32> Indices;
    UPROPERTY(EditAnywhere, Category="FORGE") TArray<FVector> Normals;
    UPROPERTY(EditAnywhere, Category="FORGE") FLinearColor Tint = FLinearColor::White;
    UPROPERTY(EditAnywhere, Category="FORGE") UMaterialInterface* SurfaceMaterial = nullptr;
    UFUNCTION(BlueprintCallable, CallInEditor, Category="FORGE") void Rebuild();
    virtual void OnConstruction(const FTransform& Transform) override;
    virtual void BeginPlay() override;
};

UCLASS()
class FORGEDEMO_API AForgeStop : public AActor
{
    GENERATED_BODY()
public:
    AForgeStop();
    UPROPERTY(EditAnywhere, Category="FORGE") int32 Sequence = 0;
    UPROPERTY(EditAnywhere, Category="FORGE") FVector Target = FVector::ZeroVector;
    UPROPERTY(EditAnywhere, Category="FORGE") float EyeHeight = 0;
    UPROPERTY(EditAnywhere, Category="FORGE") FString Occluder;
    UPROPERTY(EditAnywhere, Category="FORGE") FString Prompt;
    UPROPERTY(EditAnywhere, Category="FORGE") FString Finding;
};

UCLASS()
class FORGEDEMO_API AForgeInvestigator : public ACharacter
{
    GENERATED_BODY()
public:
    AForgeInvestigator();
    virtual void BeginPlay() override;
    virtual void Tick(float DeltaSeconds) override;
    FString Status;
    FString LatestFinding;
private:
    UPROPERTY() TArray<AForgeStop*> Stops;
    int32 Stage = 0;
};

UCLASS()
class FORGEDEMO_API AForgeHud : public AHUD
{
    GENERATED_BODY()
    virtual void DrawHUD() override;
};

UCLASS()
class FORGEDEMO_API AForgeGameMode : public AGameModeBase
{
    GENERATED_BODY()
public:
    AForgeGameMode();
};
