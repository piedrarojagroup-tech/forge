#include "ForgePlayable.h"
#include "Camera/CameraComponent.h"
#include "Components/CapsuleComponent.h"
#include "EngineUtils.h"
#include "Engine/World.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"
#include "Materials/MaterialInterface.h"
#include "Components/SceneComponent.h"
#include "Modules/ModuleManager.h"
#include "ProceduralMeshComponent.h"
IMPLEMENT_MODULE(FDefaultModuleImpl, ForgeDemo)

AForgeMesh::AForgeMesh()
{
    Surface = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("FORGE mesh"));
    RootComponent = Surface;
    Surface->bUseComplexAsSimpleCollision = true;
    Surface->SetCollisionProfileName(TEXT("BlockAll"));
}

void AForgeMesh::Rebuild()
{
    if (Points.IsEmpty() || Indices.IsEmpty()) return;
    TArray<FLinearColor> Colors;
    Colors.Init(Tint, Points.Num());
    Surface->CreateMeshSection_LinearColor(0, Points, Indices, Normals, {}, Colors, {}, true);
    if (SurfaceMaterial) Surface->SetMaterial(0, SurfaceMaterial);
}
void AForgeMesh::OnConstruction(const FTransform& T) { Super::OnConstruction(T); Rebuild(); }
void AForgeMesh::BeginPlay() { Super::BeginPlay(); Rebuild(); }

AForgeStop::AForgeStop()
{
    RootComponent = CreateDefaultSubobject<USceneComponent>(TEXT("FORGE stop"));
}

AForgeInvestigator::AForgeInvestigator()
{
    PrimaryActorTick.bCanEverTick = true;
    GetCapsuleComponent()->InitCapsuleSize(24.f,85.f);
    auto* Eye = CreateDefaultSubobject<UCameraComponent>(TEXT("Eyes"));
    Eye->SetupAttachment(GetCapsuleComponent());
    Eye->SetRelativeLocation(FVector(0,0,70));
    bUseControllerRotationYaw = false;
    GetCharacterMovement()->MaxWalkSpeed = 280;
    GetCharacterMovement()->MaxStepHeight = 32;
}

void AForgeInvestigator::BeginPlay()
{
    Super::BeginPlay();
    for (TActorIterator<AForgeStop> It(GetWorld()); It; ++It) Stops.Add(*It);
    Stops.Sort([](const AForgeStop& A, const AForgeStop& B){return A.Sequence < B.Sequence;});
}

void AForgeInvestigator::Tick(float Dt)
{
    Super::Tick(Dt);
    auto* PC = Cast<APlayerController>(GetController());
    if (!PC) return;
    auto Axis = [PC](const FKey& Positive, const FKey& Negative)
    {
        return int32(PC->IsInputKeyDown(Positive)) - int32(PC->IsInputKeyDown(Negative));
    };
    AddActorLocalRotation(FRotator(0, Axis(EKeys::Right,EKeys::Left)*95.f*Dt, 0));
    AddMovementInput(GetActorForwardVector(), Axis(EKeys::W,EKeys::S));
    AddMovementInput(GetActorRightVector(), Axis(EKeys::D,EKeys::A));
    if (Stage < Stops.Num())
    {
        AForgeStop* Stop = Stops[Stage];
        const double Distance = FVector::Dist2D(GetActorLocation(),Stop->GetActorLocation()) / 100.;
        Status = FString::Printf(TEXT("%d/%d   %s   %.1f m%s"),Stage+1,Stops.Num(),*Stop->Prompt,
            Distance,Distance <= 2 ? TEXT("    [E] Inspect") : TEXT(""));
        if (Distance <= 2 && PC->WasInputKeyJustPressed(EKeys::E))
        {
            if (!Stop->Occluder.IsEmpty())
            {
                const FVector Eye = Stop->GetActorLocation() + FVector::UpVector * Stop->EyeHeight;
                FHitResult Hit;
                FCollisionQueryParams Params;
                Params.bTraceComplex = true;
                Params.AddIgnoredActor(this);
                GetWorld()->LineTraceSingleByChannel(Hit, Eye, Stop->Target, ECC_Visibility, Params);
                auto* Surface = Cast<AForgeMesh>(Hit.GetActor());
                if (!Surface || !Surface->SourceName.StartsWith(Stop->Occluder))
                {
                    LatestFinding = TEXT("The sightline does not support this conclusion.");
                    return;
                }
                SetActorRotation(FRotator(0, (Stop->Target-Eye).Rotation().Yaw, 0));
            }
            LatestFinding = Stop->Finding;
            ++Stage;
        }
    }
    else Status = TEXT("Investigation complete / 调查完成");
}

void AForgeHud::DrawHUD()
{
    Super::DrawHUD();
    auto* Pawn = Cast<AForgeInvestigator>(GetOwningPawn());
    if (!Pawn) return;
    DrawRect(FLinearColor(0,0,0,.78f), 12,12,760,100);
    DrawText(TEXT("FORGE   WASD: move   Left/Right: turn   E: inspect"),FLinearColor::White,20,20);
    DrawText(Pawn->Status,FLinearColor::Yellow,20,48);
    DrawText(Pawn->LatestFinding,FLinearColor::White,20,76);
}
AForgeGameMode::AForgeGameMode() { DefaultPawnClass = AForgeInvestigator::StaticClass(); HUDClass = AForgeHud::StaticClass(); }
